const audioContext = new (window.AudioContext || window.webkitAudioContext)();
const activeVoices = new Set();
const pressedVoices = new Map();
const pressedKeys = new Set();
let sustain = false;
let sustainMode = "switch";
const sustainedNotes = new Set();

const visualKeyboard = document.getElementById("visualKeyboard");
const sustainButton = document.getElementById("sustainButton");
const sustainModeButton = document.getElementById("sustainModeButton");
const sustainLabel = document.getElementById("sustainLabel");
const octaveDownButton = document.getElementById("octaveDownButton");
const octaveUpButton = document.getElementById("octaveUpButton");
const octaveShiftOutput = document.getElementById("octaveShift");
const rangeLabel = document.getElementById("rangeLabel");

const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
let octaveShift = 0;
const minimumOctaveShift = -1;
const maximumOctaveShift = 2;

const mapping = new Map();
const assignmentsByMidi = new Map();
const noteAssignments = {
  z: [
    ["z", "G2"], ["x", "A2"], ["c", "B2"], ["v", "C3"], ["b", "D3"],
    ["n", "E3"], ["m", "F3"], [",", "G3"], [".", "A3"], ["/", "B3"],
  ],
  a: [
    ["a", "F#2"], ["s", "G#2"], ["d", "A#2"], ["g", "C#3"],
    ["h", "D#3"], ["k", "F#3"], ["l", "G#3"], [";", "A#3"],
  ],
  q: [
    ["q", "C4"], ["w", "D4"], ["e", "E4"], ["r", "F4"], ["t", "G4"],
    ["y", "A4"], ["u", "B4"], ["i", "C5"], ["o", "D5"], ["p", "E5"],
    ["[", "F5"], ["]", "G5"],
  ],
  number: [
    ["2", "C#4"], ["3", "D#4"], ["5", "F#4"], ["6", "G#4"],
    ["7", "A#4"], ["9", "C#5"], ["0", "D#5"], ["=", "F#5"],
  ],
};

function noteToMidi(note) {
  const match = /^([A-G]#?)(-?\d+)$/.exec(note);
  if (!match) throw new Error(`Invalid note name: ${note}`);
  const noteIndex = noteNames.indexOf(match[1]);
  return (Number(match[2]) + 1) * 12 + noteIndex;
}

Object.entries(noteAssignments).forEach(([row, assignments]) => {
  assignments.forEach(([key, note]) => {
    const midi = noteToMidi(note);
    mapping.set(key, midi);
    if (!assignmentsByMidi.has(midi)) assignmentsByMidi.set(midi, []);
    assignmentsByMidi.get(midi).push({ key, row });
  });
});

const baseMidiNotes = [...mapping.values()];
const lowestMidiNote = Math.min(...baseMidiNotes);
const highestMidiNote = Math.max(...baseMidiNotes);
const keyboardStartMidi = lowestMidiNote - 1;

function midiToName(midiNumber) {
  const octave = Math.floor(midiNumber / 12) - 1;
  return `${noteNames[midiNumber % 12]}${octave}`;
}

function frequencyForMidi(midiNumber) {
  return 440 * Math.pow(2, (midiNumber - 69) / 12);
}

function getKeyName(event) {
  if (event.code === "Space") return " ";

  const codeAliases = {
    Backquote: "`",
    Digit1: "1",
    Digit2: "2",
    Digit3: "3",
    Digit4: "4",
    Digit5: "5",
    Digit6: "6",
    Digit7: "7",
    Digit8: "8",
    Digit9: "9",
    Digit0: "0",
    Minus: "-",
    Equal: "=",
    KeyA: "a",
    KeyS: "s",
    KeyD: "d",
    KeyF: "f",
    KeyG: "g",
    KeyH: "h",
    KeyJ: "j",
    KeyK: "k",
    KeyL: "l",
    Semicolon: ";",
    Quote: "'",
    KeyQ: "q",
    KeyW: "w",
    KeyE: "e",
    KeyR: "r",
    KeyT: "t",
    KeyY: "y",
    KeyU: "u",
    KeyI: "i",
    KeyO: "o",
    KeyP: "p",
    BracketLeft: "[",
    BracketRight: "]",
    KeyZ: "z",
    KeyX: "x",
    KeyC: "c",
    KeyV: "v",
    KeyB: "b",
    KeyN: "n",
    KeyM: "m",
    Comma: ",",
    Period: ".",
    Slash: "/",
  };

  return codeAliases[event.code] || event.key.toLowerCase();
}

function createVoice(midiNumber) {
  const now = audioContext.currentTime;
  const gain = audioContext.createGain();
  const filter = audioContext.createBiquadFilter();
  const sources = [];
  const frequency = frequencyForMidi(midiNumber);
  const releaseTime = 0.38;
  const normalizedLowFrequency = Math.min(1, Math.max(0, (220 - frequency) / 180));
  const normalizedHighFrequency = Math.min(1, Math.max(0, (frequency - 500) / 1500));
  const bassCompensation = 1 + normalizedLowFrequency * 0.2;
  const harmonicCompensation = 1 + normalizedLowFrequency * 0.25;
  const highFrequencyBrightness = 1 + normalizedHighFrequency * 0.55;
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(7000 + normalizedHighFrequency * 9000, now);
  filter.Q.setValueAtTime(0.35, now);
  gain.gain.setValueAtTime(0.58 * bassCompensation * (1 - normalizedHighFrequency * 0.08), now);

  const partials = [
    { multiple: 1, level: 0.32, decay: 4.5 },
    { multiple: 2, level: 0.18, decay: 3.0 },
    { multiple: 3, level: 0.11, decay: 2.1 },
    { multiple: 4, level: 0.075, decay: 1.55 },
    { multiple: 5, level: 0.052, decay: 1.15 },
    { multiple: 6, level: 0.037, decay: 0.9 },
    { multiple: 7, level: 0.027, decay: 0.72 },
    { multiple: 8, level: 0.019, decay: 0.6 },
  ];
  const decayScale = Math.min(1.35, Math.max(0.72, Math.sqrt(220 / frequency))) *
    (1 - normalizedHighFrequency * 0.18);
  const inharmonicity = 0.00015 + frequency * 0.00000015;

  partials.forEach((partial, index) => {
    const partialFrequency = frequency * partial.multiple *
      Math.sqrt(1 + inharmonicity * partial.multiple * partial.multiple);
    const decay = partial.decay * decayScale;
    const oscillator = audioContext.createOscillator();
    const partialGain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(partialFrequency, now);
    const detuneAmount = (index % 2 === 0 ? -0.6 : 0.6) * (1 - normalizedHighFrequency * 0.8);
    oscillator.detune.setValueAtTime(detuneAmount, now);
    const attackTime = (0.018 + index * 0.003) * (1 - normalizedHighFrequency * 0.65);
    let partialLevel = partial.multiple === 1
      ? partial.level * bassCompensation * (1 - normalizedHighFrequency * 0.12)
      : partial.level * (index <= 4 ? harmonicCompensation : 1);
    if (partial.multiple >= 2) {
      partialLevel *= highFrequencyBrightness;
    }
    partialGain.gain.setValueAtTime(0.0001, now);
    partialGain.gain.exponentialRampToValueAtTime(partialLevel, now + attackTime);
    partialGain.gain.setValueAtTime(partialLevel, now + attackTime);
    partialGain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    oscillator.connect(partialGain);
    partialGain.connect(filter);
    oscillator.start(now);
    const stopTime = now + decay + 0.05;
    oscillator.stop(stopTime);
    sources.push({ node: oscillator, stopTime });
  });

  filter.connect(gain);
  gain.connect(audioContext.destination);

  return {
    sources,
    gain,
    filter,
    releaseTime,
  };
}

function noteOn(key) {
  if (!mapping.has(key) || pressedKeys.has(key)) return;
  if (audioContext.state === "suspended") audioContext.resume();

  const midiNumber = mapping.get(key);
  const voice = createVoice(midiNumber + octaveShift * 12);
  pressedKeys.add(key);
  pressedVoices.set(key, voice);
  activeVoices.add(voice);
  setKeyActive(key);
}

function noteOff(key) {
  if (!pressedKeys.has(key)) return;
  pressedKeys.delete(key);
  setKeyActive(key);

  const voice = pressedVoices.get(key);
  pressedVoices.delete(key);
  if (!voice) return;

  if (sustain) {
    sustainedNotes.add(voice);
  } else {
    releaseVoice(voice);
  }
}

function releaseVoice(voice) {
  if (!activeVoices.has(voice)) return;
  activeVoices.delete(voice);
  sustainedNotes.delete(voice);

  const now = audioContext.currentTime;
  voice.gain.gain.cancelScheduledValues(now);
  voice.gain.gain.setValueAtTime(Math.max(voice.gain.gain.value, 0.0001), now);
  voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + voice.releaseTime);
  voice.sources.forEach(({ node, stopTime }) => {
    if (now < stopTime) node.stop(now + voice.releaseTime + 0.04);
  });
}

function setKeyActive(key) {
  document.querySelectorAll(".key[data-keys]").forEach((element) => {
    const assignedKeys = JSON.parse(element.dataset.keys);
    element.classList.toggle("active", assignedKeys.some((assignedKey) => pressedKeys.has(assignedKey)));
  });
}

function setSustain(active) {
  sustain = active;
  sustainButton.setAttribute("aria-pressed", String(sustain));
  sustainLabel.textContent = sustain ? "ON" : "OFF";

  if (!sustain) {
    for (const voice of [...sustainedNotes]) releaseVoice(voice);
  }
}

function toggleSustain() {
  setSustain(!sustain);
}

function buildVisualKeyboard() {
  visualKeyboard.replaceChildren();
  const octaveOffset = octaveShift * 12;
  const rangeStart = keyboardStartMidi + octaveOffset;
  const rangeEnd = highestMidiNote + octaveOffset;
  const totalWhiteCount = Array.from(
    { length: rangeEnd - rangeStart + 1 },
    (_, index) => rangeStart + index,
  ).filter((midiNumber) => ![1, 3, 6, 8, 10].includes(midiNumber % 12)).length;

  function addVisualKey(midiNumber, isBlack, whiteIndex) {
    const assignments = assignmentsByMidi.get(midiNumber - octaveOffset) || [];
    const keys = assignments.map((assignment) => assignment.key);
    const primaryKey = keys[0];
    const key = document.createElement("button");
    key.type = "button";
    key.className = `key ${isBlack ? "black" : "white"}`;
    key.dataset.midi = String(midiNumber);
    key.dataset.keys = JSON.stringify(keys);
    if (primaryKey) key.dataset.key = primaryKey;

    if (isBlack) {
      key.style.left = `${(whiteIndex / totalWhiteCount) * 100}%`;
      key.style.width = `${68 / totalWhiteCount}%`;
    }

    const keyLabel = keys.map(formatKey).join(" / ");
    const noteLabel = midiNumber % 12 === 0 ? midiToName(midiNumber) : "";
    key.innerHTML = `${noteLabel ? `<span class="key-name">${noteLabel}</span>` : ""}${keyLabel ? `<span class="key-label">${keyLabel}</span>` : ""}`;
    key.addEventListener("pointerdown", (event) => pointerNoteOn(event, primaryKey));
    key.addEventListener("pointerup", () => pointerNoteOff(primaryKey));
    key.addEventListener("pointerleave", () => pointerNoteOff(primaryKey));
    visualKeyboard.appendChild(key);
  }

  let whiteIndex = 0;
  for (let midiNumber = rangeStart; midiNumber <= rangeEnd; midiNumber += 1) {
    if (![1, 3, 6, 8, 10].includes(midiNumber % 12)) {
      addVisualKey(midiNumber, false, whiteIndex);
      whiteIndex += 1;
    } else {
      addVisualKey(midiNumber, true, whiteIndex);
    }
  }

  pressedKeys.forEach((key) => setKeyActive(key));
  rangeLabel.textContent = `${midiToName(lowestMidiNote + octaveOffset)} – ${midiToName(highestMidiNote + octaveOffset)}`;
  octaveShiftOutput.textContent = octaveShift > 0 ? `+${octaveShift}` : String(octaveShift);
  octaveDownButton.disabled = octaveShift <= minimumOctaveShift;
  octaveUpButton.disabled = octaveShift >= maximumOctaveShift;
}

function pointerNoteOn(event, key) {
  if (!key) return;
  event.preventEvent?.();
  event.preventDefault();
  event.currentTarget.setPointerCapture?.(event.pointerId);
  noteOn(key);
}

function pointerNoteOff(key) {
  if (!key) return;
  noteOff(key);
}

function formatKey(key) {
  const names = { ";": ";", "'": "'", ",": ",", ".": ".", "/": "/", "[": "[", "]": "]", "`": "`", "-": "-", "=": "=" };
  return names[key] || key.toUpperCase();
}

function changeOctave(direction) {
  const nextOctave = octaveShift + direction;
  if (nextOctave < minimumOctaveShift || nextOctave > maximumOctaveShift) return;

  for (const voice of [...activeVoices]) releaseVoice(voice);
  pressedVoices.clear();
  pressedKeys.clear();
  octaveShift = nextOctave;
  buildVisualKeyboard();
}

window.addEventListener("keydown", (event) => {
  if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
    event.preventDefault();
    if (!event.repeat) changeOctave(event.code === "ArrowLeft" ? -1 : 1);
    return;
  }

  if (event.code === "Space") {
    if (event.repeat) return;
    if (sustainMode === "switch" && event.target === sustainButton) return;
    event.preventDefault();
    if (sustainMode === "hold") {
      setSustain(true);
    } else {
      toggleSustain();
    }
    return;
  }

  const key = getKeyName(event);
  if (mapping.has(key)) {
    event.preventDefault();
    noteOn(key);
  }
});

window.addEventListener("keyup", (event) => {
  if (event.code === "Space") {
    if (sustainMode === "hold") setSustain(false);
    return;
  }
  const key = getKeyName(event);
  if (mapping.has(key)) {
    event.preventDefault();
    noteOff(key);
  }
});

window.addEventListener("blur", () => {
  setSustain(false);
  for (const key of [...pressedKeys]) noteOff(key);
});

sustainModeButton.addEventListener("click", () => {
  setSustain(false);
  sustainMode = sustainMode === "switch" ? "hold" : "switch";
  sustainModeButton.textContent = sustainMode === "switch" ? "Switch" : "Hold";
  sustainModeButton.setAttribute(
    "aria-label",
    sustainMode === "switch" ? "Change sustain mode (Hold)" : "Change sustain mode (Switch)",
  );
});

sustainButton.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  if (sustainMode === "hold") setSustain(true);
});

sustainButton.addEventListener("pointerup", () => {
  if (sustainMode === "hold") setSustain(false);
});

sustainButton.addEventListener("pointerleave", () => {
  if (sustainMode === "hold") setSustain(false);
});

sustainButton.addEventListener("click", () => {
  if (sustainMode === "switch") toggleSustain();
});

octaveDownButton.addEventListener("click", () => changeOctave(-1));
octaveUpButton.addEventListener("click", () => changeOctave(1));

buildVisualKeyboard();
