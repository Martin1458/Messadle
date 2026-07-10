const XOR_KEY = 42;

function encode(str) {
  const bytes = [...str].map(c => c.charCodeAt(0) ^ XOR_KEY);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function decode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  try {
    const bytes = [...atob(str)].map(c => c.charCodeAt(0) ^ XOR_KEY);
    return String.fromCharCode(...bytes);
  } catch { return null; }
}

let currentMode = 'creator';
const overlay = document.getElementById('modal-overlay');
const modalBody = document.getElementById('modal-body');

const INFO = {
  creator: `
    <p>Type a secret phrase in the box, then tap <strong>Generate Link</strong>.</p>
    <p>Share the link with a friend. They'll try to guess your phrase one letter at a time, Wordle-style.</p>
    <p>You can add an optional hint to give the player a nudge in the right direction.</p>
  `,
  player: `
    <p>Guess the hidden phrase! Type letters to fill a row, then press <strong>Enter</strong> to submit.</p>
    <p>Spaces are shown as gaps. You only guess the letters.</p>
    <div class="color-key"><div class="swatch" style="background:#538d4e"></div>Right letter, right position</div>
    <div class="color-key"><div class="swatch" style="background:#b59f3b"></div>Right letter, wrong position</div>
    <div class="color-key"><div class="swatch" style="background:#3a3a3c"></div>Letter not in the phrase</div>
    <p>You have unlimited guesses, keep going until you crack it!</p>
  `,
};

document.getElementById('info-btn').addEventListener('click', () => {
  modalBody.innerHTML = INFO[currentMode];
  overlay.classList.add('open');
});
document.getElementById('modal-close').addEventListener('click', () => overlay.classList.remove('open'));
overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.remove('open'); });

const params = new URLSearchParams(window.location.search);
const encodedPhrase = params.get('p');
const encodedHint = params.get('h');

if (encodedPhrase) {
  const phrase = decode(encodedPhrase);
  if (phrase && /^[A-Z]([A-Z ]*[A-Z])?$/.test(phrase.trim())) {
    const hint = encodedHint ? decode(encodedHint) : null;
    startGame(phrase.trim(), hint);
  } else {
    showCreator();
  }
} else {
  showCreator();
}

function getShareBase() {
  return new URL('.', window.location.href).href;
}

function showCreator() {
  currentMode = 'creator';
  document.getElementById('creator').style.display = 'flex';

  const phraseInput = document.getElementById('phrase-input');
  const hintInput = document.getElementById('hint-input');
  const btn = document.getElementById('generate-btn');
  const linkBox = document.getElementById('link-box');
  const linkDisplay = document.getElementById('link-display');
  const copyBtn = document.getElementById('copy-btn');

  phraseInput.addEventListener('input', () => {
    const pos = phraseInput.selectionStart;
    const cleaned = phraseInput.value.replace(/[^a-zA-Z ]/g, '').toUpperCase();
    if (phraseInput.value !== cleaned) {
      phraseInput.value = cleaned;
      phraseInput.setSelectionRange(pos, pos);
    }
  });

  btn.addEventListener('click', () => {
    const val = phraseInput.value.trim().replace(/  +/g, ' ');
    if (!val || !/[A-Z]/.test(val)) {
      phraseInput.focus();
      return;
    }

    const shareUrl = new URL(getShareBase());
    shareUrl.searchParams.set('p', encode(val));

    const hintVal = hintInput.value.trim();
    if (hintVal) shareUrl.searchParams.set('h', encode(hintVal));

    linkDisplay.textContent = shareUrl.href;
    linkBox.style.display = 'flex';
  });

  phraseInput.addEventListener('keydown', e => { if (e.key === 'Enter') btn.click(); });

  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(linkDisplay.textContent).then(() => {
      copyBtn.textContent = 'Copied!';
      setTimeout(() => { copyBtn.textContent = 'Copy Link'; }, 2000);
    });
  });
}

function startGame(phrase, hint) {
  currentMode = 'player';
  document.getElementById('creator').style.display = 'none';
  document.getElementById('game').style.display = 'flex';

  if (hint) {
    document.getElementById('hint-text').textContent = hint;
    document.getElementById('hint-display').style.display = 'block';
  }

  const slots = [...phrase].map(ch => ch === ' ' ? 'space' : 'letter');
  const words = phrase.split(' ');
  const wordRanges = [];
  const slotWordIndices = [];
  const phraseLetters = [...phrase].filter(ch => ch !== ' ');
  const letterCount = phraseLetters.length;
  const spaceCount = slots.filter(s => s === 'space').length;

  let slotCursor = 0;
  words.forEach((word, wordIndex) => {
    const start = slotCursor;
    for (let i = 0; i < word.length; i++) {
      slotWordIndices[slotCursor] = wordIndex;
      slotCursor++;
    }
    wordRanges[wordIndex] = { start, end: slotCursor - 1 };
  });

  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  const avail = Math.min(window.innerWidth - 24, viewportHeight - 260, 520);
  const spaceW = spaceCount * (12 + 5);
  const tileGaps = (slots.length - 1) * 5;
  const tileSize = Math.max(22, Math.min(60, Math.floor((avail - spaceW - tileGaps) / letterCount)));
  const fontSize = tileSize >= 50 ? '1.3rem' : tileSize >= 38 ? '1.1rem' : tileSize >= 28 ? '0.9rem' : '0.72rem';
  document.documentElement.style.setProperty('--tile-size', tileSize + 'px');

  const state = {
    guesses: [],
    current: '',
    solved: false,
    colors: [],
    keyColors: {},
    solvedWords: new Set(),
  };

  function getLockedLetterCount() {
    let total = 0;
    state.solvedWords.forEach(wordIndex => {
      total += words[wordIndex].length;
    });
    return total;
  }

  function getEditableLetterCount() {
    return letterCount - getLockedLetterCount();
  }

  function buildActiveLetters() {
    const letters = new Array(letterCount).fill('');
    let currentIndex = 0;

    for (let i = 0; i < letterCount; i++) {
      const wordIndex = slotWordIndices[i];
      if (state.solvedWords.has(wordIndex)) {
        letters[i] = phraseLetters[i];
      } else {
        letters[i] = state.current[currentIndex] || '';
        currentIndex++;
      }
    }

    return letters;
  }

  function markSolvedWords(colors) {
    words.forEach((word, wordIndex) => {
      if (state.solvedWords.has(wordIndex)) return;
      const range = wordRanges[wordIndex];
      const isSolved = colors.slice(range.start, range.end + 1).every(color => color === 'green');
      if (isSolved) state.solvedWords.add(wordIndex);
    });
  }

  function getColors(guess) {
    const result = new Array(letterCount).fill('grey');
    const remaining = [...phraseLetters];

    for (let i = 0; i < letterCount; i++) {
      if (guess[i] === phraseLetters[i]) {
        result[i] = 'green';
        remaining[i] = null;
      }
    }

    for (let i = 0; i < letterCount; i++) {
      if (result[i] === 'green') continue;
      const j = remaining.indexOf(guess[i]);
      if (j !== -1) {
        result[i] = 'yellow';
        remaining[j] = null;
      }
    }

    return result;
  }

  function updateKeyColors(guess, colors) {
    const pri = { green: 3, yellow: 2, grey: 1 };
    for (let i = 0; i < guess.length; i++) {
      const letter = guess[i];
      const color = colors[i];
      if (!state.keyColors[letter] || pri[color] > pri[state.keyColors[letter]]) state.keyColors[letter] = color;
    }
  }

  function buildRow(letters, colors) {
    const row = document.createElement('div');
    row.className = 'row';
    let li = 0;

    slots.forEach(slot => {
      if (slot === 'space') {
        const gap = document.createElement('div');
        gap.className = 'space-gap';
        row.appendChild(gap);
      } else {
        const tile = document.createElement('div');
        tile.className = 'tile';
        tile.style.fontSize = fontSize;
        const letter = letters ? (letters[li] || '') : '';
        tile.textContent = letter;
        if (colors) tile.classList.add(colors[li]);
        else if (letter) tile.classList.add('filled');
        row.appendChild(tile);
        li++;
      }
    });

    return row;
  }

  function render() {
    const grid = document.getElementById('grid');
    grid.innerHTML = '';
    state.guesses.forEach((guess, i) => grid.appendChild(buildRow([...guess], state.colors[i])));
    if (!state.solved) {
      const active = buildRow(buildActiveLetters(), null);
      active.id = 'active-row';
      grid.appendChild(active);
    }
    renderKeyboard();
  }

  const KB_ROWS = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['Enter', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫'],
  ];

  function renderKeyboard() {
    const kb = document.getElementById('keyboard');
    kb.innerHTML = '';

    KB_ROWS.forEach(row => {
      const rowEl = document.createElement('div');
      rowEl.className = 'kb-row';
      row.forEach(key => {
        const btn = document.createElement('button');
        btn.className = 'key' + (key === 'Enter' || key === '⌫' ? ' wide' : '');
        btn.textContent = key;
        const col = state.keyColors[key];
        if (col) btn.classList.add(col);
        btn.addEventListener('click', () => handleKey(key));
        rowEl.appendChild(btn);
      });
      kb.appendChild(rowEl);
    });
  }

  function handleKey(key) {
    if (state.solved) return;
    if (key === '⌫' || key === 'Backspace') {
      state.current = state.current.slice(0, -1);
      render();
    } else if (key === 'Enter') {
      if (state.current.length < getEditableLetterCount()) {
        const row = document.getElementById('active-row');
        if (row) {
          row.classList.remove('shake');
          void row.offsetWidth;
          row.classList.add('shake');
        }
        return;
      }
      submitGuess();
    } else if (/^[A-Z]$/.test(key) && state.current.length < getEditableLetterCount()) {
      state.current += key;
      render();
    }
  }

  function submitGuess() {
    const guess = buildActiveLetters().join('');
    const colors = getColors(guess);
    state.guesses.push(guess);
    state.colors.push(colors);
    updateKeyColors(guess, colors);
    markSolvedWords(colors);
    state.current = '';

    if (guess === phraseLetters.join('')) {
      state.solved = true;
      render();
      const n = state.guesses.length;
      const winEl = document.getElementById('win-msg');
      winEl.textContent = `You got it in ${n} guess${n === 1 ? '' : 'es'}!`;
      winEl.style.display = 'block';
    } else {
      render();
    }
  }

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Backspace') handleKey('Backspace');
    else if (e.key === 'Enter') handleKey('Enter');
    else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toUpperCase());
  });

  render();
}