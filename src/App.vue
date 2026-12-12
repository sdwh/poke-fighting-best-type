<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue';
import { TYPE_CHART, TYPE_COLORS, ALL_TYPES, type PokemonType } from './data/typeChart';
import { TRANSLATIONS, REGIONS } from './data/translations';
import { offlineReady, isOnline } from './pwa';
import { tokenizePokemonName, matchPokemonNameInput } from './utils/nameTyping';

interface Pokemon {
  id: number;
  names: { en: string; ja: string };
  types: PokemonType[];
  sprite: string;
  stats: Record<string, number>;
}

interface GameState {
  score: number;
  history: Array<{ 
    id: number; 
    names: { en: string; ja: string }; 
    types: PokemonType[]; 
    selected: PokemonType; 
    multiplier: number; 
    points: number;
    bestTypes: PokemonType[];
    maxMultiplier: number;
  }>;
  wrongIds: number[];
  language: 'en' | 'ja';
  selectedRegions: string[];
  useIcons: boolean;
  layoutMode: 'compact' | 'relaxed';
}

const typeIcons = import.meta.glob('./assets/icons/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const getTypeIcon = (type: PokemonType) => {
  return typeIcons[`./assets/icons/${type}.svg`];
};

const currentPokemon = ref<Pokemon | null>(null);
const loading = ref(false);
const showResult = ref(false);
const showSettings = ref(false);
const lastMultiplier = ref(1);
const lastPoints = ref(0);
const selectedType = ref<PokemonType | null>(null);
const typedInput = ref('');
const nameInput = ref('');
const inputShake = ref(false);

const TYPE_ALIASES: Record<PokemonType, string[]> = {
  normal: ['normal', 'nomaru', 'no-maru', 'noomaru'],
  fire: ['fire', 'honoo', 'hono'],
  water: ['water', 'mizu', 'midu'],
  electric: ['electric', 'denki'],
  grass: ['grass', 'kusa'],
  ice: ['ice', 'koori', 'kori'],
  fighting: ['fighting', 'kakutou', 'kakuto'],
  poison: ['poison', 'doku'],
  ground: ['ground', 'jimen', 'zimen'],
  flying: ['flying', 'hikou', 'hiko'],
  psychic: ['psychic', 'esupa', 'esupaa', 'esupa-'],
  bug: ['bug', 'mushi', 'musi'],
  rock: ['rock', 'iwa'],
  ghost: ['ghost', 'gosuto', 'goosuto', 'go-suto'],
  dragon: ['dragon', 'doragon'],
  dark: ['dark', 'aku'],
  steel: ['steel', 'hagane'],
  fairy: ['fairy', 'feari', 'fearii', 'feari-'],
};

const matchedTypes = computed<PokemonType[]>(() => {
  const q = typedInput.value.trim().toLowerCase();
  if (!q) return [];

  const exact = ALL_TYPES.filter(type => TYPE_ALIASES[type].includes(q));
  if (exact.length > 0) return exact;

  return ALL_TYPES.filter(type => TYPE_ALIASES[type].some(alias => alias.startsWith(q)));
});

const resolvedTypedType = computed<PokemonType | null>(() => {
  return matchedTypes.value.length === 1 ? matchedTypes.value[0] : null;
});

const typedGhostSuffix = computed<string>(() => {
  const q = typedInput.value.trim().toLowerCase();
  if (!q || matchedTypes.value.length === 0) return '';

  const preferJa = gameState.value.language === 'ja';
  const candidates = matchedTypes.value;

  const getOrderedAliases = (type: PokemonType) => {
    const [en, ...ja] = TYPE_ALIASES[type];
    return preferJa ? [...ja, en] : [en, ...ja];
  };

  for (const type of candidates) {
    if (TYPE_ALIASES[type].includes(q)) return '';
  }

  for (const type of candidates) {
    const match = getOrderedAliases(type).find(alias => alias.startsWith(q));
    if (match) return match.slice(q.length);
  }

  return '';
});

const gameState = ref<GameState>({
  score: 0,
  history: [],
  wrongIds: [],
  language: 'en',
  selectedRegions: REGIONS.map(r => r.id),
  useIcons: true,
  layoutMode: 'compact'
});

const t = computed(() => TRANSLATIONS[gameState.value.language]);

const currentPokemonNameTokens = computed(() => {
  if (!currentPokemon.value) return [];
  return tokenizePokemonName(
    currentPokemon.value.names[gameState.value.language],
    gameState.value.language
  );
});

const nameMatch = computed(() => {
  return matchPokemonNameInput(nameInput.value, currentPokemonNameTokens.value);
});

// 計算當前選擇地區的所有寶可夢 ID 集合
const currentPool = computed(() => {
  const pool: number[] = [];
  const activeRanges = REGIONS.filter(r => gameState.value.selectedRegions.includes(r.id)).map(r => r.range);
  activeRanges.forEach(([start, end]) => {
    for (let i = start; i <= end; i++) pool.push(i);
  });
  return pool;
});

// 計算當前 Pool 中已回答過的 ID
const answeredInPool = computed(() => {
  const historyIds = new Set(gameState.value.history.map(h => h.id));
  return currentPool.value.filter(id => historyIds.has(id));
});

const bestTypesForCurrent = computed(() => {
  if (!currentPokemon.value) return { types: [], multiplier: 0 };
  let maxM = 0;
  let types: PokemonType[] = [];
  ALL_TYPES.forEach(type => {
    const m = calculateMultiplier(type, currentPokemon.value!.types);
    if (m > maxM) {
      maxM = m;
      types = [type];
    } else if (m === maxM) {
      types.push(type);
    }
  });
  return { types, multiplier: maxM };
});

const weaknessesForCurrent = computed(() => {
  if (!currentPokemon.value) return { x4: [] as PokemonType[], x2: [] as PokemonType[] };
  const x4: PokemonType[] = [];
  const x2: PokemonType[] = [];
  ALL_TYPES.forEach(type => {
    const m = calculateMultiplier(type, currentPokemon.value!.types);
    if (m === 4) x4.push(type);
    else if (m === 2) x2.push(type);
  });
  return { x4, x2 };
});

let lastTouchEnd = 0;
const handleTouchEnd = (event: TouchEvent) => {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) {
    event.preventDefault();
  }
  lastTouchEnd = now;
};

const handleKeyDown = (event: KeyboardEvent) => {
  if (showSettings.value || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

  if (event.key === 'Escape') {
    if (showResult.value && nameInput.value) {
      event.preventDefault();
      nameInput.value = '';
    } else if (!showResult.value && typedInput.value) {
      event.preventDefault();
      typedInput.value = '';
    }
    return;
  }

  if (showResult.value) {
    if (loading.value || !currentPokemon.value) return;

    if (event.key === 'Backspace') {
      if (nameInput.value) {
        event.preventDefault();
        nameInput.value = nameInput.value.slice(0, -1);
      }
      return;
    }

    if (event.key === 'Enter' && !event.repeat) {
      event.preventDefault();
      if (!nameInput.value || nameMatch.value.isComplete) {
        fetchNewPokemon();
      } else {
        inputShake.value = false;
        requestAnimationFrame(() => {
          inputShake.value = true;
        });
      }
      return;
    }

    if (event.key === ' ' && nameInput.value.length > 0) {
      event.preventDefault();
      if (nameInput.value.length < 32) {
        nameInput.value += ' ';
      }
      return;
    }

    if (/^[a-zA-Z0-9\-'.:]$/.test(event.key)) {
      event.preventDefault();
      if (nameInput.value.length < 32) {
        nameInput.value += event.key.toLowerCase();
      }
    }
    return;
  }

  if (loading.value || !currentPokemon.value) return;

  if (event.key === 'Backspace') {
    if (typedInput.value) {
      event.preventDefault();
      typedInput.value = typedInput.value.slice(0, -1);
    }
    return;
  }

  if (event.key === 'Enter') {
    if (!typedInput.value) return;
    event.preventDefault();
    if (resolvedTypedType.value) {
      const targetType = resolvedTypedType.value;
      typedInput.value = '';
      handleTypeSelect(targetType);
    } else {
      inputShake.value = false;
      requestAnimationFrame(() => {
        inputShake.value = true;
      });
    }
    return;
  }

  if (/^[a-zA-Z-]$/.test(event.key)) {
    event.preventDefault();
    if (typedInput.value.length < 16) {
      typedInput.value += event.key.toLowerCase();
    }
  }
};

onMounted(() => {
  const saved = localStorage.getItem('poke_type_master_v3');
  if (saved) {
    gameState.value = { ...gameState.value, ...JSON.parse(saved) };
  }
  fetchNewPokemon();
  document.addEventListener('touchend', handleTouchEnd, false);
  window.addEventListener('keydown', handleKeyDown);
});

onUnmounted(() => {
  document.removeEventListener('touchend', handleTouchEnd, false);
  window.removeEventListener('keydown', handleKeyDown);
});

const saveGame = () => {
  localStorage.setItem('poke_type_master_v3', JSON.stringify(gameState.value));
};

// 監聽地區變化，自動重新整理
watch(() => gameState.value.selectedRegions, () => {
  fetchNewPokemon();
}, { deep: true });

watch(() => gameState.value.language, () => {
  nameInput.value = '';
});

const fetchNewPokemon = async () => {
  if (currentPool.value.length === 0) return;
  
  loading.value = true;
  showResult.value = false;
  selectedType.value = null;
  typedInput.value = '';
  nameInput.value = '';
  
  try {
    // 優先挑選未回答過的
    const unanswered = currentPool.value.filter(id => !answeredInPool.value.includes(id));
    const targetPool = unanswered.length > 0 ? unanswered : currentPool.value;
    const id = targetPool[Math.floor(Math.random() * targetPool.length)];

    const [res, specRes] = await Promise.all([
      fetch(`https://pokeapi.co/api/v2/pokemon/${id}`),
      fetch(`https://pokeapi.co/api/v2/pokemon-species/${id}`)
    ]);
    const data = await res.json();
    const speciesData = await specRes.json();
    
    const jaName = speciesData.names.find((n: any) => n.language.name === 'ja-Hrkt')?.name || 
                   speciesData.names.find((n: any) => n.language.name === 'ja')?.name || data.name;
    const enName = speciesData.names.find((n: any) => n.language.name === 'en')?.name || data.name;

    currentPokemon.value = {
      id: data.id,
      names: { en: enName, ja: jaName },
      types: data.types.map((t: any) => t.type.name as PokemonType),
      sprite: data.sprites.other['official-artwork'].front_default || data.sprites.front_default,
      stats: {
        hp: data.stats[0].base_stat,
        atk: data.stats[1].base_stat,
        def: data.stats[2].base_stat,
        spa: data.stats[3].base_stat,
        spd: data.stats[4].base_stat,
        spe: data.stats[5].base_stat
      }
    };
  } catch (error) {
    console.error("Failed to fetch pokemon", error);
  } finally {
    loading.value = false;
  }
};

const calculateMultiplier = (attackType: PokemonType, defenderTypes: PokemonType[]): number => {
  let multiplier = 1;
  defenderTypes.forEach(defType => {
    const effect = TYPE_CHART[attackType][defType];
    if (effect !== undefined) multiplier *= effect;
  });
  return multiplier;
};

const handleTypeSelect = (type: PokemonType) => {
  if (showResult.value || !currentPokemon.value) return;
  
  typedInput.value = '';
  nameInput.value = '';
  selectedType.value = type;
  const multiplier = calculateMultiplier(type, currentPokemon.value.types);
  let points = 0;
  
  if (multiplier === 4) points = 10;
  else if (multiplier === 2) points = 1;
  else if (multiplier === 1) points = 0;
  else points = -5;
  
  lastMultiplier.value = multiplier;
  lastPoints.value = points;
  gameState.value.score += points;
  
  const { types: bTypes, multiplier: bMult } = bestTypesForCurrent.value;

  gameState.value.history.push({
    id: currentPokemon.value.id,
    names: { ...currentPokemon.value.names },
    types: [...currentPokemon.value.types],
    selected: type,
    multiplier,
    points,
    bestTypes: bTypes,
    maxMultiplier: bMult
  });
  
  if (points < 0 && !gameState.value.wrongIds.includes(currentPokemon.value.id)) {
    gameState.value.wrongIds.push(currentPokemon.value.id);
  }
  
  showResult.value = true;
  saveGame();
};

const resetProgress = () => {
  if (confirm(gameState.value.language === 'ja' ? 'すべての進度をリセットしますか？' : 'Reset all progress?')) {
    gameState.value.score = 0;
    gameState.value.history = [];
    gameState.value.wrongIds = [];
    saveGame();
    fetchNewPokemon();
  }
};

const getEffectText = (m: number) => {
  if (m === 4) return t.value.effect_4x;
  if (m === 2) return t.value.effect_2x;
  if (m === 1) return t.value.effect_1x;
  if (m === 0) return t.value.effect_0x;
  return t.value.effect_low;
};

const toggleRegion = (rid: string) => {
  const index = gameState.value.selectedRegions.indexOf(rid);
  if (index > -1) {
    if (gameState.value.selectedRegions.length > 1) {
      gameState.value.selectedRegions.splice(index, 1);
    }
  } else {
    gameState.value.selectedRegions.push(rid);
  }
  saveGame();
};

const getStatColor = (key: string) => {
  const colors: any = { hp: '#FF0000', atk: '#F08030', def: '#F8D030', spa: '#6890F0', spd: '#78C850', spe: '#F85888' };
  return colors[key] || '#ccc';
};
</script>

<template>
  <div class="app-container" :class="gameState.language">
    <header>
      <div class="title-row">
        <h1>{{ t.title }}</h1>
        <button class="settings-toggle" @click="showSettings = !showSettings">⚙️</button>
      </div>
      
      <div class="stats">
        <div class="stat-card">
          <span class="label">{{ t.score }}</span>
          <span class="value">{{ gameState.score }}</span>
        </div>
        <div class="stat-card">
          <span class="label">{{ t.wrong }}</span>
          <span class="value">{{ gameState.wrongIds.length }}</span>
        </div>
        <div class="stat-card progress">
          <span class="label">{{ gameState.language === 'ja' ? '進度' : 'Progress' }}</span>
          <span class="value">{{ answeredInPool.length }} / {{ currentPool.length }}</span>
        </div>
      </div>
    </header>

    <div v-if="showSettings" class="settings-panel">
      <div class="settings-group">
        <label>{{ t.language }}</label>
        <div class="lang-btns">
          <button :class="{ active: gameState.language === 'en' }" @click="gameState.language = 'en'; saveGame()">EN</button>
          <button :class="{ active: gameState.language === 'ja' }" @click="gameState.language = 'ja'; saveGame()">JA</button>
        </div>
      </div>
      
      <div class="settings-group">
        <label>{{ t.regions }}</label>
        <div class="region-grid">
          <button 
            v-for="reg in REGIONS" 
            :key="reg.id"
            :class="{ active: gameState.selectedRegions.includes(reg.id) }"
            @click="toggleRegion(reg.id)"
          >
            {{ reg.name[gameState.language] }}
          </button>
        </div>
      </div>

      <div class="settings-group">
        <label>{{ (t as any).useIcons }}</label>
        <div class="lang-btns">
          <button :class="{ active: gameState.useIcons }" @click="gameState.useIcons = true; saveGame()">{{ gameState.language === 'ja' ? 'はい' : 'Yes' }}</button>
          <button :class="{ active: !gameState.useIcons }" @click="gameState.useIcons = false; saveGame()">{{ gameState.language === 'ja' ? 'いいえ' : 'No' }}</button>
        </div>
      </div>

      <div class="settings-group">
        <label>{{ (t as any).layoutMode }}</label>
        <div class="lang-btns">
          <button :class="{ active: gameState.layoutMode === 'compact' }" @click="gameState.layoutMode = 'compact'; saveGame()">{{ (t as any).compact }}</button>
          <button :class="{ active: gameState.layoutMode === 'relaxed' }" @click="gameState.layoutMode = 'relaxed'; saveGame()">{{ (t as any).relaxed }}</button>
        </div>
      </div>

      <div v-if="offlineReady || !isOnline" class="pwa-status">
        ✈️ {{ isOnline ? t.offlineReady : t.offlineActive }}
      </div>

      <div class="settings-actions">
        <button class="reset-btn" @click="resetProgress">
          {{ gameState.language === 'ja' ? '進度リセット' : 'Reset Progress' }}
        </button>
        <button class="close-settings" @click="showSettings = false">OK</button>
      </div>
    </div>

    <main v-if="currentPokemon">
      <div class="pokemon-display" :class="{ 'is-loading': loading }">
        <div v-if="loading" class="loader">{{ t.loading }}</div>
        <template v-else>
          <img :src="currentPokemon.sprite" :alt="currentPokemon.names[gameState.language]" class="pokemon-img" />
          <h2 class="pokemon-name">#{{ currentPokemon.id }} {{ currentPokemon.names[gameState.language] }}</h2>
          <div class="reveal-types" v-if="showResult">
            <span v-for="type in currentPokemon.types" :key="type" class="type-badge" :style="{ backgroundColor: TYPE_COLORS[type] }">
              <img v-if="gameState.useIcons" :src="getTypeIcon(type)" class="mini-icon" :alt="type" />
              {{ (t as any).typeNames[type] }}
            </span>
          </div>

          <div class="stats-bar-container">
            <div v-for="(val, key) in currentPokemon.stats" :key="key" class="stat-row">
              <span class="stat-label">{{ (t as any)[key] }}</span>
              <div class="stat-bar-bg">
                <div class="stat-bar-fill" :style="{ width: `${Math.min((val / 160) * 100, 100)}%`, backgroundColor: getStatColor(key) }"></div>
              </div>
              <span class="stat-val">{{ val }}</span>
            </div>
          </div>
        </template>
      </div>

      <div class="feedback" v-if="showResult" :class="lastPoints > 0 ? 'pos' : (lastPoints < 0 ? 'neg' : 'neu')">
        <div class="result-title">{{ getEffectText(lastMultiplier) }}</div>

        <div class="weakness-list" v-if="weaknessesForCurrent.x4.length > 0 || weaknessesForCurrent.x2.length > 0">
          <div v-if="weaknessesForCurrent.x4.length > 0" class="weakness-row">
            <span class="mult-badge mult-4x">4x</span>
            <div class="weakness-types">
              <span v-for="type in weaknessesForCurrent.x4" :key="type" class="mini-type" :style="{ backgroundColor: TYPE_COLORS[type] }">
                <img v-if="gameState.useIcons" :src="getTypeIcon(type)" class="mini-icon" :alt="type" />
                {{ (t as any).typeNames[type] }}
              </span>
            </div>
          </div>

          <div v-if="weaknessesForCurrent.x2.length > 0" class="weakness-row">
            <span class="mult-badge mult-2x">2x</span>
            <div class="weakness-types">
              <span v-for="type in weaknessesForCurrent.x2" :key="type" class="mini-type" :style="{ backgroundColor: TYPE_COLORS[type] }">
                <img v-if="gameState.useIcons" :src="getTypeIcon(type)" class="mini-icon" :alt="type" />
                {{ (t as any).typeNames[type] }}
              </span>
            </div>
          </div>
        </div>

        <button @click="fetchNewPokemon" class="next-btn">
          {{ t.next }} <kbd class="next-key-hint">Enter ↵</kbd>
        </button>
        <div class="spell-hint" :class="{ done: nameMatch.isComplete }">
          {{ nameMatch.isComplete ? `✓ ${currentPokemon.names[gameState.language]}` : t.spellHint }}
        </div>
      </div>

      <div class="type-grid" :class="[gameState.layoutMode, { disabled: showResult }]">
        <button 
          v-for="type in ALL_TYPES" 
          :key="type"
          class="type-btn"
          :style="{ 
            backgroundColor: TYPE_COLORS[type],
            outline: selectedType === type ? '4px solid white' : 'none',
            opacity: showResult && selectedType !== type ? 0.5 : 1
          }"
          @click="handleTypeSelect(type)"
        >
          <img v-if="gameState.useIcons" :src="getTypeIcon(type)" class="type-icon" :alt="type" />
          <span class="type-name">{{ (t as any).typeNames[type] }}</span>
        </button>
      </div>
    </main>

    <footer v-if="gameState.history.length > 0">
      <h3>{{ t.recent }}</h3>
      <div class="history-list">
        <div v-for="(h, i) in gameState.history.slice().reverse().slice(0, 5)" :key="i" class="history-item">
          <div class="h-info">
            <span class="h-name">#{{ h.id }} {{ h.names[gameState.language] }}</span>
            <div class="h-best">
              {{ t.best }}: 
              <span v-for="bt in h.bestTypes" :key="bt" class="mini-type" :style="{ backgroundColor: TYPE_COLORS[bt] }">
                <img v-if="gameState.useIcons" :src="getTypeIcon(bt)" class="mini-icon" :alt="bt" />
                {{ (t as any).typeNames[bt] }}
              </span>
              ({{ h.maxMultiplier }}x)
            </div>
          </div>
          <span :class="h.points > 0 ? 'pos-text' : (h.points < 0 ? 'neg-text' : '')" class="h-points">
            {{ h.points > 0 ? '+' : '' }}{{ h.points }}
          </span>
        </div>
      </div>
    </footer>

    <div
      v-if="!showResult && typedInput"
      class="keyboard-hud"
      :class="{ shake: inputShake, invalid: matchedTypes.length === 0 }"
      @animationend="inputShake = false"
    >
      <div class="hud-main">
        <span class="hud-typed">{{ typedInput }}<span v-if="typedGhostSuffix" class="hud-ghost">{{ typedGhostSuffix }}</span></span>
        <span
          v-if="resolvedTypedType"
          class="mini-type hud-match"
          :style="{ backgroundColor: TYPE_COLORS[resolvedTypedType] }"
        >
          <img v-if="gameState.useIcons" :src="getTypeIcon(resolvedTypedType)" class="mini-icon" :alt="resolvedTypedType" />
          {{ (t as any).typeNames[resolvedTypedType] }}
        </span>
      </div>
      <div v-if="matchedTypes.length > 1" class="hud-candidates">
        <span
          v-for="type in matchedTypes.slice(0, 4)"
          :key="type"
          class="mini-type"
          :style="{ backgroundColor: TYPE_COLORS[type] }"
        >
          {{ (t as any).typeNames[type] }}
        </span>
      </div>
      <div class="hud-hints">
        <span v-if="resolvedTypedType"><kbd>Enter</kbd></span>
        <button type="button" class="hud-esc" @click="typedInput = ''"><kbd>Esc</kbd></button>
      </div>
    </div>

    <div
      v-if="showResult && nameInput && currentPokemon"
      class="keyboard-hud"
      :class="{ shake: inputShake, invalid: !nameMatch.isValidPrefix, complete: nameMatch.isComplete }"
      @animationend="inputShake = false"
    >
      <div class="hud-main">
        <span class="hud-typed">{{ nameInput }}<span v-if="nameMatch.ghostSuffix" class="hud-ghost">{{ nameMatch.ghostSuffix }}</span></span>
        <span class="hud-name-badge" :class="{ complete: nameMatch.isComplete }">
          {{ nameMatch.isComplete ? '✓ ' : '' }}{{ currentPokemon.names[gameState.language] }}
        </span>
      </div>
      <div class="hud-hints">
        <span v-if="nameMatch.isComplete"><kbd>Enter</kbd></span>
        <button type="button" class="hud-esc" @click="nameInput = ''"><kbd>Esc</kbd></button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app-container {
  max-width: 600px;
  margin: 0 auto;
  padding: 15px;
  font-family: 'Segoe UI', 'Hiragino Kaku Gothic ProN', 'Meiryo', sans-serif;
  color: #fff;
  background-color: #1a1a1a;
  min-height: 100vh;
}

header { margin-bottom: 15px; }
.title-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
h1 { font-size: 1.1rem; margin: 0; color: #ffcb05; text-shadow: 2px 2px #3b4cca; }

.settings-toggle { background: none; border: none; font-size: 1.4rem; cursor: pointer; padding: 5px; }

.stats { display: flex; gap: 8px; }
.stat-card {
  background: #333;
  padding: 4px 8px;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
}
.stat-card.progress { flex: 1.5; background: #222; border: 1px solid #444; }
.label { font-size: 0.6rem; color: #aaa; text-transform: uppercase; }
.value { font-weight: 800; font-size: 0.9rem; }

.settings-panel {
  background: #2a2a2a;
  padding: 15px;
  border-radius: 12px;
  margin-bottom: 15px;
  border: 1px solid #444;
  box-shadow: 0 10px 30px rgba(0,0,0,0.5);
}

.settings-group { margin-bottom: 12px; }
.settings-group label { display: block; font-size: 0.8rem; color: #888; margin-bottom: 5px; }

.lang-btns { display: flex; gap: 8px; }
.lang-btns button, .region-grid button {
  background: #333;
  color: #888;
  border: 1px solid #444;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.75rem;
  transition: all 0.2s;
}
.lang-btns button.active, .region-grid button.active {
  background: #3b4cca;
  color: white;
  border-color: #ffcb05;
}

.region-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }

.settings-actions { display: flex; gap: 10px; margin-top: 15px; }
.pwa-status {
  margin-top: 10px;
  font-size: 0.72rem;
  color: #9ca3af;
  text-align: center;
}
.reset-btn {
  flex: 1;
  padding: 8px;
  background: rgba(239, 68, 68, 0.2);
  border: 1px solid #ef4444;
  color: #ef4444;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 800;
  cursor: pointer;
}
.reset-btn:hover { background: #ef4444; color: white; }

.close-settings {
  flex: 1;
  padding: 8px;
  background: #555;
  border: none;
  color: white;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 800;
  cursor: pointer;
}

.pokemon-display {
  background: #2a2a2a;
  border-radius: 20px;
  padding: 12px;
  text-align: center;
  margin-bottom: 12px;
  box-shadow: 0 8px 25px rgba(0,0,0,0.5);
  min-height: 280px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
}

.pokemon-img {
  width: 120px;
  height: 120px;
  object-fit: contain;
  filter: drop-shadow(0 0 8px rgba(255,255,255,0.15));
}

.pokemon-name { margin: 6px 0; font-size: 1.1rem; letter-spacing: 1px; }

.stats-bar-container {
  width: 100%;
  max-width: 300px;
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.stat-row { display: flex; align-items: center; gap: 8px; font-size: 0.6rem; }
.stat-label { width: 45px; text-align: right; color: #888; font-weight: 800; }
.stat-bar-bg { flex: 1; height: 4px; background: #444; border-radius: 2px; overflow: hidden; }
.stat-bar-fill { height: 100%; border-radius: 2px; transition: width 0.5s ease-out; }
.stat-val { width: 25px; text-align: left; font-weight: 800; }

.type-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 14px;
  border-radius: 15px;
  font-size: 0.75rem;
  font-weight: 800;
  text-shadow: 1px 1px 3px rgba(0,0,0,0.8);
  box-shadow: 0 2px 5px rgba(0,0,0,0.3);
}

.mini-icon { width: 14px; height: 14px; }

.feedback {
  text-align: center;
  padding: 10px;
  border-radius: 12px;
  margin-bottom: 12px;
  animation: slideDown 0.3s ease-out;
}
.feedback.pos { background: rgba(74, 222, 128, 0.15); border: 1px solid #4ade80; }
.feedback.neg { background: rgba(248, 113, 113, 0.15); border: 1px solid #f87171; }
.feedback.neu { background: rgba(156, 163, 175, 0.15); border: 1px solid #9ca3af; }

.result-title { font-weight: 800; font-size: 1rem; margin-bottom: 8px; }

.weakness-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  margin-bottom: 10px;
}
.weakness-row {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
}
.weakness-types {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
}
.mult-badge {
  font-size: 0.72rem;
  font-weight: 900;
  padding: 2px 7px;
  border-radius: 999px;
  min-width: 28px;
}
.mult-4x {
  background: rgba(251, 191, 36, 0.22);
  color: #fbbf24;
  border: 1px solid #fbbf24;
}
.mult-2x {
  background: rgba(255, 255, 255, 0.12);
  color: #e5e7eb;
  border: 1px solid rgba(255, 255, 255, 0.28);
}

.mini-type {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 0.7rem;
  margin: 0 3px;
  font-weight: 800;
  text-shadow: 1px 1px 2px rgba(0,0,0,0.8);
}

.next-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #3b4cca;
  color: white;
  border: none;
  padding: 6px 20px;
  border-radius: 20px;
  font-weight: 800;
  cursor: pointer;
  margin-top: 5px;
}
.next-key-hint {
  display: none;
  font-size: 0.65rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.28);
  font-family: inherit;
}
.spell-hint {
  display: none;
  margin-top: 6px;
  font-size: 0.7rem;
  color: rgba(255, 255, 255, 0.55);
}
.spell-hint.done {
  color: #4ade80;
  font-weight: 700;
}
@media (hover: hover) and (pointer: fine) {
  .next-key-hint {
    display: inline-block;
  }
  .spell-hint {
    display: block;
  }
}

.type-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.type-grid.disabled { pointer-events: none; }

.type-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px solid rgba(255,255,255,0.2);
  padding: 10px 4px;
  border-radius: 8px;
  color: white;
  font-weight: 800;
  cursor: pointer;
  font-size: 0.75rem;
  text-shadow: 1px 1px 4px rgba(0,0,0,0.9);
  transition: transform 0.1s, box-shadow 0.1s, filter 0.1s;
}
.type-icon { 
  width: 32px; 
  height: 32px; 
  margin-bottom: 4px;
  filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));
}
.type-btn:hover { transform: translateY(-2px); filter: brightness(1.1); box-shadow: 0 5px 15px rgba(0,0,0,0.4); }
.type-btn:active { transform: scale(0.95); }

footer { margin-top: 20px; border-top: 1px solid #333; padding-top: 10px; }
footer h3 { font-size: 0.85rem; color: #888; margin-bottom: 8px; }
.history-list { display: flex; flex-direction: column; gap: 5px; }
.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: #222;
  padding: 5px 10px;
  border-radius: 6px;
}
.h-info { display: flex; flex-direction: column; }
.h-name { font-size: 0.75rem; font-weight: 800; }
.h-best { font-size: 0.65rem; color: #aaa; display: flex; align-items: center; }
.h-points { font-weight: 800; font-size: 0.9rem; }

.pos-text { color: #4ade80; }
.neg-text { color: #f87171; }

@keyframes slideDown {
  from { opacity: 0; transform: translateY(-10px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes hudShake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-5px); }
  75% { transform: translateX(5px); }
}

.keyboard-hud {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 100;
  background: rgba(30, 30, 30, 0.94);
  border: 1px solid #555;
  border-radius: 12px;
  padding: 10px 14px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 140px;
}
.keyboard-hud.invalid {
  border-color: #ef4444;
}
.keyboard-hud.complete {
  border-color: #4ade80;
}
.hud-name-badge {
  font-size: 0.72rem;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.1);
  color: #e5e7eb;
  white-space: nowrap;
}
.hud-name-badge.complete {
  background: rgba(74, 222, 128, 0.2);
  color: #4ade80;
  border: 1px solid rgba(74, 222, 128, 0.5);
}
.keyboard-hud.shake {
  animation: hudShake 0.2s ease-in-out;
}
.hud-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hud-typed {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 1.05rem;
  font-weight: 800;
  color: #ffcb05;
  letter-spacing: 0.5px;
}
.hud-ghost {
  color: rgba(255, 255, 255, 0.35);
  font-weight: 600;
}
.hud-candidates {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.hud-hints {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  font-size: 0.65rem;
  color: #aaa;
}
.hud-esc {
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  cursor: pointer;
}
.keyboard-hud kbd {
  background: #3a3a3a;
  border: 1px solid #666;
  border-radius: 4px;
  padding: 1px 5px;
  font-family: inherit;
  font-size: 0.65rem;
  color: #e5e7eb;
}

@media (min-width: 400px) {
  .type-grid.compact { grid-template-columns: repeat(6, 1fr); }
  .type-grid.relaxed { grid-template-columns: repeat(3, 1fr); }
}
</style>
