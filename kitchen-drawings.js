/* Outline drawings for recipes without a photo. Each is a dish with one or two of the main ingredients in it.
   Picked from the recipe's title first, then its ingredients, so a new recipe gets a drawing by itself.
   Plain SVG with no page code, so a later app can use the same ones. */
(() => {
// Ingredients, each in a 48 x 48 box.
const food = {
  chilli: '<path d="M13 13c1 13 9 22 27 23-15 7-34-1-33-21 0-5 6-6 6-2z"/><path d="M10 11c0-4 2-6 6-7"/><path d="M13 21c2 5 5 8 9 11"/>',
  lime: '<circle cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="13.500"/><path d="M24 11v26M12.700 17.500l22.600 13M12.700 30.500l22.600-13"/>',
  egg: '<path d="M23 7c7 0 8 5 12 8s8 8 5 14-9 4-13 7-12 4-16-2-1-9-2-14 5-13 14-13z"/><circle cx="24" cy="23" r="7"/>',
  boiled: '<path d="M17 5c7 0 12 11 12 20s-5 14-12 14S5 34 5 25 10 5 17 5z"/><circle cx="17" cy="26" r="6.500"/><path d="M31 13c6 0 12 9 12 17s-4 12-11 12c-3 0-5-1-7-3"/><path d="M32 24c4 0 6 3 6 6s-3 6-6 6"/>',
  ricecake: '<path d="M43.5 24.0A4.6 4.6 0 0 1 41.6 32.5A4.6 4.6 0 0 1 36.2 39.2A4.6 4.6 0 0 1 28.3 43.0A4.6 4.6 0 0 1 19.7 43.0A4.6 4.6 0 0 1 11.8 39.2A4.6 4.6 0 0 1 6.4 32.5A4.6 4.6 0 0 1 4.5 24.0A4.6 4.6 0 0 1 6.4 15.5A4.6 4.6 0 0 1 11.8 8.8A4.6 4.6 0 0 1 19.7 5.0A4.6 4.6 0 0 1 28.3 5.0A4.6 4.6 0 0 1 36.2 8.8A4.6 4.6 0 0 1 41.6 15.5A4.6 4.6 0 0 1 43.5 24.0z"/><path d="M12 19c2-6 8-8 13-7s10 3 11 9-1 12-7 14-13 1-16-4-3-7-1-12z"/><circle cx="20" cy="20" r="4.200"/><circle cx="29.500" cy="23" r="4.200"/><circle cx="21" cy="30" r="4.200"/><path d="M20 19.500v1M29.500 22.500v1M21 29.500v1"/>',
  stuffed: '<path d="M14 9c-7 6-8 20-1 29 3 4 8 6 11 6s8-2 11-6c7-9 6-23-1-29-3-3-7-1-10 1-3-2-7-4-10-1z"/><path d="M24 10c0-3 1-5 4-7"/><path d="M16 17c2-3 5-1 7-2s6 0 7 3 4 4 3 8-2 4-3 7-4 4-7 4-5-1-7-4-3-4-3-8 1-5 3-8z"/><path d="M20 22l1 1M28 21l-1 1M24 27v1M19 30l1-1M28 31l-1-1"/>',
  pod: '<path d="M4 34c2-5 5-5 7-9s6-4 8-7 7-3 9-6 7-3 11-6c3 5 1 9-1 11s-2 7-6 9-4 6-8 7-6 4-11 4-6 1-9-3z"/><circle cx="14" cy="30" r="3.500"/><circle cx="23" cy="24" r="3.500"/><circle cx="32" cy="17" r="3.500"/><path d="M39 6l4-3"/>',
  cracker: '<path d="M9 7q3 3 5 0t5 0 5 0 5 0 5 0 5 0v34q-3-3-5 0t-5 0-5 0-5 0-5 0-5 0z"/><path d="M15 19c2-5 7-3 9-5s8 1 9 5 2 9-2 12-7 1-10 1-7-1-8-5 1-5 2-8z"/><path d="M21 22l1 1M28 21l-1 1M24 28h1"/>',
  bark: '<path d="M8 11l17-6 16 8-3 15 4 9-19 7-15-8 3-12z"/><circle cx="19" cy="17" r="4"/><circle cx="31" cy="21" r="3"/><circle cx="21" cy="32" r="3.500"/><path d="M27 12l3 1M14 26l2 2M31 32l3-2M26 26l1 2"/>',
  cucumber: '<circle cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="13.500"/><path d="M24 15v3M31 19l-2 2M33 26l-3-.5M27 33l-1-3M19 32l1.500-2.500M15 25l3-.5M17 18l2 2"/>',
  peanut: '<path d="M14 6c7-3 14 2 14 9 0 5 3 6 7 9 8 6 6 18-4 19-9 1-14-5-14-12 0-5-2-7-5-10C7 16 8 9 14 6z"/><path d="M16 12c-2 2-1 5 1 7M21 13v3M24 29l-1 4M30 28c3 3 4 6 2 9M27 36l2 1"/>',
  poachedtoast: '<path d="M10 43V22C3 18 5 6 16 6h16c11 0 13 12 6 16v21q-14 2-28 0z"/><path d="M16 13c4-3 11-1 11 4s-4 8-9 7-7-8-2-11z"/><path d="M25 27c4-2 10 0 10 5s-4 7-9 6-6-9-1-11z"/><path d="M17 17c1-2 4-2 5 0M26 31c1-2 4-2 5 0M14 34h1M18 38h1M33 17h1M32 22h1"/>',
  scrambledtoast: '<path d="M10 43V22C3 18 5 6 16 6h16c11 0 13 12 6 16v21q-14 2-28 0z"/><path d="M14 18c-2-4 3-8 6-5 2-4 8-3 8 0 4-2 8 2 5 5 4 2 3 7 0 8 3 3 1 8-3 7-1 4-7 4-8 1-4 3-9 0-7-4-4-1-4-6-1-7-3-1-3-5 0-5z"/><path d="M19 19c2-2 4 0 5-2M27 22c2 0 3 2 1 3M18 27c2-1 3 1 5 0M25 31c1-1 3-1 3 1"/>',
  friedtoast: '<path d="M10 43V22C3 18 5 6 16 6h16c11 0 13 12 6 16v21q-14 2-28 0z"/><path d="M23 12c6-1 7 4 10 7s4 8 0 11-6 2-9 6-9 1-10-4-3-7-1-11 4-8 10-9z"/><circle cx="23.500" cy="23.500" r="5.500"/><path d="M21 22c.5-1 1-1.500 2-1.500M30 27h1M17 30h1M27 17h1"/>',
  scoop: '<path d="M7 20h24l-3 16c0 2-2 3-4 3H14c-2 0-4-1-4-3z"/><path d="M7 20c3-7 7-10 12-10s9 3 12 10M31 21l13-7c3-1 3 4 1 5l-15 8"/><path d="M15 16h1M20 14h1M23 17h1"/>',
  sausage: '<path d="M7 22c0-6 7-8 11-4 6 6 13 8 21 6 6-1 9 7 3 10-12 5-25 1-33-7-1-1-2-3-2-5z"/><path d="M7 20l-4-3M44 28l3 2M17 24l4-3M25 29l3-4M33 31l1-5"/>',
  broccoli: '<path d="M18 28c-7 3-13-3-10-9-3-6 4-11 9-9 3-6 13-6 15 0 6-2 12 4 9 9 3 6-4 12-10 9"/><path d="M18 28c3 5 3 10 2 15h9c-1-5 0-10 2-15M18 28c2 2 4 2 6 0 2 2 5 2 7 0M16 18c2-2 5-1 6 1M29 16c2-1 5 0 5 2"/>',
  pasta: '<path d="M6 12c4 1 11 6 15 9 2-1 4-1 6 0 4-3 11-8 15-9-1 3-1 5 1 7-2 2-2 4-1 6s-1 4 0 7c-4-1-11-4-15-7-2 1-4 1-6 0-4 3-11 6-15 7 1-3-1-5 0-7s1-4-1-6c2-2 2-4 1-7z"/><path d="M21 21c-1 1-1 3 0 4M27 21c1 1 1 3 0 4M24 21v4"/>',
  meatballs: '<circle cx="14" cy="32" r="10"/><circle cx="34" cy="32" r="10"/><path d="M15 22c0-6 4-10 9-10s9 4 9 10"/><path d="M11 29l2 1M16 34l1-2M31 30l2-1M36 35l1-2M22 17l2 1M27 20l1-1"/>',
  halloumi: '<path d="M8 13q16-5 32 0 3 11 0 22-16 5-32 0-3-11 0-22z"/><path d="M15 16l-4 13M23 14l-6 21M31 14l-6 21M37 17l-5 17"/>',
  pittapizza: '<path d="M24 11c12 0 21 5 21 13s-9 13-21 13S3 32 3 24s9-13 21-13z"/><path d="M12 19c4-4 9-3 13-4s11 1 14 5-1 9-6 11-8 1-13 2-11-1-13-5 1-6 5-9z"/><circle cx="17" cy="24" r="3.500"/><circle cx="32" cy="25" r="3.500"/><path d="M22 19c2-2 5-2 6-1-1 2-4 3-6 1zM23 29c1-1 4-1 5 0-2 1-4 1-5 0z"/>',
  noodles: '<path d="M4 46c-1-14 6-26 19-26s21 12 20 26"/><path d="M10 46c-1-11 4-20 13-20s15 9 14 20"/><path d="M16 46c-1-8 2-14 7-14s9 6 8 14"/><path d="M22 46c0-4 0-7 2-8"/><path d="M8 27c2-9 9-14 17-13s13 5 15 11"/>',
  fullpepper: '<path d="M8 21c-3 9 3 24 9 24 3 0 4-2 7-2s4 2 7 2c6 0 12-15 9-24"/><path d="M8 21c-1-4 4-5 6-3 1-4 6-4 8-1 2-3 7-2 8 1 3-2 10-1 10 3-4 4-28 4-32 0z"/><path d="M16 21h1M23 20h1M30 21h1M15 29c0 4 1 8 3 11M33 28c0 4-1 8-3 11"/><path d="M15 11c2-4 6-5 9-3 4-2 8 0 9 4-5 2-13 2-18-1zM24 8c0-3 1-4 3-5"/>',
  muffin: '<path d="M10 25l5 19h18l5-19"/><path d="M10 26c-6-1-7-8-2-10 0-7 8-11 16-11s16 4 16 11c5 2 4 9-2 10-5 2-9-1-14 0s-9 2-14 0z"/><path d="M18 28l2 16M30 28l-2 16M24 28v16"/><path d="M15 15l2 1M23 11l2 1M31 16l2-1M21 19l2 1M28 21h2M12 21l1-1"/>',
  fish: '<path d="M5 24c7-12 21-13 29-3l9-7c-2 6-2 14 0 20l-9-7c-8 10-22 9-29-3z"/><circle cx="13" cy="22" r=".8"/><path d="M19 16c3 5 3 11 0 16M26 21c1 2 1 4 0 6"/>',
  avocado: '<path d="M24 5c5 0 7 5 9 11s7 9 7 16c0 7-7 11-16 11S8 39 8 32c0-7 5-10 7-16s4-11 9-11z"/><circle cx="24" cy="29" r="6"/>',
  tin: '<ellipse cx="24" cy="15" rx="17" ry="7"/><path d="M7 15v26M41 15v26"/><ellipse cx="24" cy="15" rx="5" ry="2"/><path d="M15 30c4-4 9-4 13 0l4-3v6l-4-3c-4 4-9 4-13 0z"/>',
  leaf: '<path d="M10 40C6 22 16 8 39 7c1 22-10 34-27 31"/><path d="M8 43c5-12 13-20 23-27M18 28v-8M24 22h8"/>',
  pepper: '<path d="M24 14c4-6 16-4 16 6 0 9-5 22-10 22-3 0-3-2-6-2s-3 2-6 2c-5 0-10-13-10-22 0-10 12-12 16-6z"/><path d="M24 14c0-4 1-7 5-9"/><path d="M24 14c-3 1-6 5-6 11M31 20c1 4 0 9-2 13"/>',
  burger: '<path d="M8 20c0-9 8-13 16-13s16 4 16 13z"/><path d="M6 25c3 3 5-1 9 1s5-1 9 1 5-2 9 0 6 1 9-2"/><path d="M9 31h30M9 36h30"/><path d="M18 13h1M25 11h1M31 14h1"/>',
  tomato: '<path d="M24 14c9-5 18 1 18 11S34 42 24 42 6 35 6 25s9-16 18-11z"/><path d="M24 14c-3-3-7-3-9-1 3 3 6 4 9 1zm0 0c3-3 7-3 9-1-3 3-6 4-9 1zm0 0c0-3 0-5 2-8"/>',
  strawberry: '<path d="M24 43c-9-4-16-13-15-21 1-6 9-7 15-4 6-3 14-2 15 4 1 8-6 17-15 21z"/><path d="M24 18c-3-5-7-7-11-6 2 4 6 6 11 6 5 0 9-2 11-6-4-1-8 1-11 6zM24 14V7"/><path d="M17 26v1M24 25v1M31 26v1M20 32v1M28 32v1"/>',
  blueberry: '<circle cx="16" cy="28" r="11"/><circle cx="35" cy="25" r="9"/><path d="M12 23l4 2 4-2-1 4M32 20l3 2 3-2"/>',
  banana: '<path d="M10 9c1 16 11 26 30 26 1 3 0 5-3 6C17 43 5 30 6 11z"/><path d="M10 9L8 5 5 6l1 5M40 35l3 1M9 16c3 12 12 20 26 22"/>',
  apple: '<path d="M24 15c8-5 18 0 17 11-1 9-7 17-12 17-2 0-3-1-5-1s-3 1-5 1C14 43 8 35 7 26 6 15 16 10 24 15z"/><path d="M24 15c0-4 1-7 4-10M27 9c3-4 7-4 10-3-2 4-6 5-10 3zM12 24c0-3 2-5 4-6"/>',
  chicken: '<path d="M29 31c-7 4-16 2-20-4S7 11 15 8s17 3 18 11c1 5-1 9-4 12z"/><path d="M29 31l7 7c-1 3 1 5 3 4s2-2 2-3c2 0 3-1 3-3s-3-3-5-2l-7-7M14 14c-2 2-2 5-1 7"/>',
  carrot: '<path d="M8 42c2-12 8-23 17-25 6 0 8 4 7 8-3 9-13 14-24 17z"/><path d="M27 17c-1-5 0-9 3-12M30 19c2-5 6-8 11-9M32 22c4-2 8-2 11 0M17 27l4 3M13 33l4 3M24 22l3 2"/>',
  bread: '<path d="M10 42V22C4 18 6 8 15 8h18c9 0 11 10 5 14v20z"/><path d="M15 37V20c-4-3-3-7 1-7h16c4 0 5 4 1 7v17"/>',
};
const spoon = '<path d="M71 50L82 24"/><ellipse cx="84" cy="18" rx="4" ry="6.500" transform="rotate(23 84 18)"/>', sticks = '<path d="M67 51L85 14M74 51L91 17"/>';
// Dishes, in a 96 x 96 box. Ingredients sit above the rim, at y = 52.
const dishes = {
  bowl: '<path d="M9 52h78c0 18-12 30-28 32H37C21 82 9 70 9 52zM20 62c2 6 6 10 11 13"/>',
  wide: '<path d="M6 52h84c-2 13-14 23-30 25H36C20 75 8 65 6 52zM36 77l-2 5h28l-2-5M18 60c3 4 7 7 12 9"/>',
  rice: '<path d="M12 52h72c0 15-9 26-23 29H35C21 78 12 67 12 52zM36 81l-2 6h28l-2-6M16 61h64"/>',
  pot: '<path d="M13 52h70v20c0 7-5 11-12 11H25c-7 0-12-4-12-11zM13 58H7c-3 0-3 7 0 7h6M83 58h6c3 0 3 7 0 7h-6M9 52h78"/>',
  small: '<path d="M14 52h68c1 9-3 19-11 26-3 3-8 5-13 5H38c-5 0-10-2-13-5-8-7-12-17-11-26zM23 61c1 5 4 9 8 12"/>',
  tray: '<path d="M8 52h80l-6 18c-1 3-3 4-6 4H20c-3 0-5-1-6-4zM18 62h60"/>',
  jar: '<path d="M26 52h44v28c0 4-3 7-7 7H33c-4 0-7-3-7-7zM23 45h50v7H23zM33 62v16"/>',
  plate: '<path d="M5 52h86c-4 9-12 14-22 14H27C17 66 9 61 5 52zM30 66v3h36v-3"/>',
};
const skillet = '<ellipse cx="41" cy="47" rx="35" ry="21"/><ellipse cx="41" cy="47" rx="30" ry="17"/><path d="M6 49c1 16 15 27 35 27s33-10 35-25"/><path d="M75 41l14-7c4-2 7 3 3 5.500L76 50"/>';
// A plate seen from above, for things that lie flat.
const top = '<circle cx="48" cy="48" r="43"/><circle cx="48" cy="48" r="36.500"/>';
const at = (name, x, y, k, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${k}) translate(-24 -24)" stroke-width="${(1.5 / k).toFixed(2)}">${food[name]}</g>`;
const wrap = inside => `<svg class="drawing" viewBox="0 0 96 96" fill="none" stroke="#17160F" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inside}</svg>`;
let made = 0;
function draw({ dish = "bowl", in: [a, b], extra = "" }) {
  if (dish === "skillet") return wrap(skillet + (a === "egg" ? at(a, 30, 45, .46) + at(a, 51, 50, .42, 70) : at(a, 31, 43, .5, -12) + at(a, 50, 53, .46, 14)) + (b === "leaf" ? at(b, 45, 36, .24, 20) + at(b, 22, 54, .2, -40) : at(b, 52, 38, .28, 15) + at(b, 28, 57, .26, -25)));
  if (dish === "top") return wrap(top + (/toast$/.test(a) ? at(a, 48, 48, 1.12, -10) : a === "pittapizza" ? at(a, 43, 35, 1.05, -18) + at(a, 53, 62, 1.05, -18) : a === "ricecake" ? at(a, 35, 38, .72, -12) + at(a, 61, 58, .72, 40) : at(a, 33, 37, .64, -12) + at(a, 62, 42, .64, 20) + at(b, 46, 67, .5)));
  const id = "rim" + ++made;
  return wrap(`<defs><clipPath id="${id}"><path d="M0 0h96v${dish === "jar" ? 45 : 52}H0z"/></clipPath></defs><g clip-path="url(#${id})">${extra === sticks ? at(a, 26, 38, .8, -10) + at(b, 51, 39, .66, 8) : dish === "jar" ? at(a, 40, 30, .7, -10) + at(b, 61, 32, .6, 10) : dish === "tray" || a === "meatballs" ? at(a, 28, 38, .76, -8) + at(a === "fullpepper" ? a : b, 67, 38, .72, 8) : at(a, 32, 37, .84, -10) + at(b, 59, 38, .76, 10)}</g>${extra}${dishes[dish]}`);
}
const hearts = '<path d="M37 15c-7-5-4-10 0-7 4-3 7 2 0 7zM56 11c-5-4-3-8 0-5 3-3 5 1 0 5z"/>';
const steam = '<path d="M41 14c-3-3 3-5 0-9M49 15c-3-3 3-5 0-9"/>';
// The first line that fits is used, so the more particular ones come first.
const dishFor = [
  [/tray ?bake|leftover stuffed/, "tray"],
  [/eggs? on toast/, "top"],
  [/muffin/, "plate"], [/pizza|rice ?cakes?|crackers?|\bbark\b|stuffed/, "top"], [/boiled eggs?|\bapple/, "plate"], [/edamame|hummus/, "bowl"], [/shakshuka|frittata|omelette|skillet|halloumi fajita/, "skillet"], [/marry me|curry|stew|chilli con|soup|dhal|dal\b|casserole/, "pot"], [/poke|salad|couscous|fajita|burrito/, "wide"], [/overnight|chia|jar/, "jar"],
  [/yogh?urt|porridge|oats|breakfast|granola|smoothie/, "small"], [/rice|noodle|ramen|stir|teriyaki/, "rice"], [/bake|roast|tray|lasagne|traybake/, "tray"], [/toast|sandwich|wrap|pancake|taco|bagel/, "plate"],
];
const foodFor = [
  ["noodles", /ramen|noodles/],
  ["pittapizza", /pitta pizza/],
  ["halloumi", /halloumi/],
  ["meatballs", /marry me|meatball/], ["sausage", /sausage/], ["broccoli", /^(?!.*pasta).*broccoli/], ["pasta", /pasta|spaghetti|penne|lasagne/],
  ["poachedtoast", /poached eggs? on toast/], ["scrambledtoast", /scrambled eggs? on toast/], ["friedtoast", /fried eggs? on toast/], ["scoop", /protein (powder|porridge)/],
  ["ricecake", /rice ?cakes?/], ["cracker", /crackers/], ["bark", /\bbark\b/], ["fullpepper", /leftover stuffed pepper/], ["stuffed", /stuffed mini pepper/], ["pod", /edamame/], ["boiled", /boiled eggs?/], ["burger", /burger/], ["egg", /\beggs?\b|shakshuka/], ["tin", /tuna/], ["fish", /salmon|cod\b|fish(?! sauce)|mackerel|sardine|prawn/], ["pepper", /fajita|bell pepper|red pepper|\bpeppers\b/], ["chicken", /chicken(?! sausage)|turkey/],
  ["muffin", /muffin/], ["strawberry", /strawberr|berry|berries/], ["blueberry", /blueberr|berry|berries/], ["banana", /banana/], ["apple", /\bapples?\b/], ["peanut", /peanut/], ["bread", /toast|(?<!pitta )bread|bagel|sandwich/], ["chilli", /thai|curry|chilli/], ["avocado", /avocado/], ["lime", /lime|lemon/],
  ["tomato", /tomato/], ["carrot", /carrot/], ["cucumber", /cucumber/], ["leaf", /spinach|basil|coriander|parsley|lettuce|kale|rocket|salad/],
];
window.reframeDrawing = recipe => {
  const title = String(recipe.title || "").toLowerCase(), rest = (recipe.ingredients || []).join(" ").toLowerCase();
  const inside = [...new Set([...foodFor.filter(f => f[1].test(title)), ...foodFor.filter(f => f[1].test(rest))].map(f => f[0]))].filter((name, i, all) => name !== "egg" || !all.includes("boiled"));
  for (const spare of ["leaf", "tomato"]) if (inside.length < 2 && !inside.includes(spare)) inside.push(spare);
  const dish = (dishFor.find(d => d[0].test(title)) || [0, "bowl"])[1];
  if (dish === "skillet") return draw({ dish, in: inside.includes("egg") ? ["egg", "leaf"] : inside });
  return draw({ dish, in: inside, extra: { pot: /marry me/.test(title) ? hearts : steam, tray: steam, small: spoon, rice: sticks, wide: /poke/.test(title) ? sticks : "" }[dish === "small" && /porridge/.test(title) ? "pot" : dish] || "" });
};
})();
