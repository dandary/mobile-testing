export const SITES = {
  calcalc: 'https://dandary.github.io/CalCalc/',
  'arcane-forge': 'https://dandary.github.io/arcane-forge-dnd/',
};

// [профиль Playwright, ориентация]. Профили iPhone дают размер экрана и сенсорный ввод,
// но движок остаётся Chromium — поведение Safari они не воспроизводят.
export const DEVICES = [
  ['Galaxy S9+', 'portrait'],
  ['iPhone 13', 'portrait'],
  ['Pixel 7', 'portrait'],
  ['Pixel 7', 'landscape'],
  ['Galaxy Tab S4', 'portrait'],
];

export const CHROME_PATH = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
