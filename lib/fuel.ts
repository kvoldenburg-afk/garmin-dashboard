/** Fuel: 20-minute meals, a daily wildcard and restaurant suggestions.
 *  Every picture is built from the FoodArt kit: one base plus a list of parts. */

export type Base = "bowl" | "plate" | "pot" | "toast" | "glass" | "pan";
export type Part =
  | "rice" | "noodles" | "potato" | "quinoa" | "chicken" | "salmon" | "tofu" | "beef" | "egg" | "greens" | "avocado"
  | "chickpeas" | "tomato" | "cucumber" | "carrot" | "corn" | "edamame" | "berries" | "banana" | "yoghurt" | "oats"
  | "fish" | "lentils" | "pepper" | "sesame" | "herbs" | "chocolate" | "kimchi" | "pancakes" | "acai" | "hummus" | "falafel";
export interface Art { base: Base; parts: Part[]; sauce?: string; steam?: boolean }

export type FuelFor = "long" | "quality" | "gym" | "easy" | "rest";
export const FUEL_FOR_LABEL: Record<FuelFor, string> = {
  long: "Before a long run", quality: "Before a hard session", gym: "After the gym", easy: "Easy day", rest: "Rest day",
};

export interface Recipe {
  id: string; name: string; minutes: number; for: FuelFor[]; art: Art;
  /** Rough per-serving estimate. */
  kcal: number; carbs: number; protein: number;
  ingredients: string[]; steps: string[]; why: string;
}

export const RECIPES: Recipe[] = [
  {
    id: "peanut-chicken", name: "Peanut-lime chicken bowl", minutes: 20, for: ["long", "quality"],
    art: { base: "bowl", parts: ["rice", "chicken", "greens", "carrot", "cucumber", "sesame"], sauce: "#c98b4a", steam: true },
    kcal: 720, carbs: 85, protein: 45,
    ingredients: ["150 g chicken breast, sliced thin", "80 g basmati rice", "1 carrot, ribboned", "½ cucumber", "Handful of spinach", "Sauce: 1 tbsp peanut butter, juice of 1 lime, 1 tsp soy, 1 tsp honey, splash of hot water"],
    steps: ["Start the rice (10–12 min).", "Season the chicken and sear 6–7 min in a hot pan.", "Shake the sauce in a jar.", "Build the bowl, pour the sauce, finish with sesame."],
    why: "Rice tops up glycogen before a long or hard day; the chicken covers protein.",
  },
  {
    id: "tahini-chicken", name: "Lemon-tahini chicken and chickpeas", minutes: 18, for: ["gym", "easy"],
    art: { base: "bowl", parts: ["quinoa", "chicken", "chickpeas", "tomato", "cucumber", "herbs"], sauce: "#e8dcc0" },
    kcal: 650, carbs: 55, protein: 50,
    ingredients: ["150 g chicken thigh", "80 g quick quinoa", "½ tin chickpeas", "Cherry tomatoes, cucumber", "Sauce: 2 tbsp Greek yoghurt, 1 tbsp tahini, lemon, garlic, salt"],
    steps: ["Simmer the quinoa (12 min).", "Pan-fry the chicken with cumin and paprika.", "Warm the chickpeas in the same pan.", "Stir the sauce, build, drizzle."],
    why: "High protein with steady carbs: right after a strength session.",
  },
  {
    id: "miso-salmon", name: "Miso-ginger salmon rice", minutes: 20, for: ["easy", "rest", "quality"],
    art: { base: "bowl", parts: ["rice", "salmon", "edamame", "avocado", "greens", "sesame"], sauce: "#b9783c", steam: true },
    kcal: 690, carbs: 70, protein: 40,
    ingredients: ["1 salmon fillet", "80 g sushi or jasmine rice", "Edamame, ½ avocado", "Glaze: 1 tbsp miso, 1 tsp honey, grated ginger, soy"],
    steps: ["Cook the rice.", "Brush the salmon with the glaze; bake or air-fry at 200 °C for 10–12 min.", "Thaw the edamame in hot water.", "Build the bowl, spoon over the pan juices."],
    why: "Omega-3 and protein for recovery; easy on a light day.",
  },
  {
    id: "gochujang-beef", name: "Gochujang beef and noodles", minutes: 15, for: ["long", "quality"],
    art: { base: "bowl", parts: ["noodles", "beef", "pepper", "greens", "egg", "sesame"], sauce: "#c4473a", steam: true },
    kcal: 780, carbs: 90, protein: 42,
    ingredients: ["120 g lean beef strips", "1 portion udon or rice noodles", "1 pepper, sliced", "1 egg", "Sauce: 1 tbsp gochujang, 1 tsp honey, soy, sesame oil"],
    steps: ["Soft-boil the egg (6½ min).", "Stir-fry the beef 2 min, then the pepper.", "Toss in the noodles and sauce.", "Top with the halved egg."],
    why: "Carb-heavy with iron from the beef: a good night before a long run.",
  },
  {
    id: "chimichurri-potato", name: "Chimichurri chicken and potatoes", minutes: 20, for: ["easy", "gym"],
    art: { base: "plate", parts: ["potato", "chicken", "tomato", "greens", "herbs"], sauce: "#5f8a3a" },
    kcal: 640, carbs: 60, protein: 46,
    ingredients: ["150 g chicken breast", "250 g baby potatoes, halved", "Rocket, tomatoes", "Chimichurri: parsley, garlic, olive oil, red wine vinegar, chilli"],
    steps: ["Microwave the potatoes 6 min, then crisp them in a pan.", "Grill the chicken alongside.", "Blitz or chop the chimichurri.", "Slice, plate, spoon over."],
    why: "Potatoes are an underrated running carb; herbs add flavour without heaviness.",
  },
  {
    id: "tofu-teriyaki", name: "Crispy tofu teriyaki", minutes: 20, for: ["rest", "easy"],
    art: { base: "bowl", parts: ["rice", "tofu", "edamame", "carrot", "greens", "sesame"], sauce: "#7a4a2a", steam: true },
    kcal: 610, carbs: 75, protein: 30,
    ingredients: ["200 g firm tofu, cubed", "80 g rice", "Carrot, greens, edamame", "Teriyaki: soy, honey, rice vinegar, garlic, cornflour"],
    steps: ["Cook the rice.", "Toss the tofu in cornflour and fry until crisp.", "Reduce the sauce 2 min, coat the tofu.", "Build the bowl."],
    why: "A lighter, plant-based night that still recovers you.",
  },
  {
    id: "oats-overnight", name: "Banana-peanut overnight oats", minutes: 5, for: ["long", "quality"],
    art: { base: "glass", parts: ["oats", "yoghurt", "banana", "berries"], sauce: "#c98b4a" },
    kcal: 520, carbs: 75, protein: 25,
    ingredients: ["60 g oats", "150 g Greek yoghurt", "1 banana", "1 tbsp peanut butter", "Milk to loosen"],
    steps: ["Stir oats, yoghurt and milk in a jar.", "Top with banana and peanut butter.", "Fridge overnight; eat 2–3 h before the run."],
    why: "The classic pre-long-run breakfast, prepped the night before.",
  },
  {
    id: "egg-fried-rice", name: "Kimchi egg fried rice", minutes: 12, for: ["easy", "rest", "gym"],
    art: { base: "pan", parts: ["rice", "kimchi", "egg", "greens", "sesame"], steam: true },
    kcal: 580, carbs: 70, protein: 24,
    ingredients: ["Leftover cooked rice (or a pouch)", "80 g kimchi", "2 eggs", "Spring onion, sesame oil"],
    steps: ["Fry the kimchi 2 min.", "Add the rice and toss until hot.", "Push aside, scramble the eggs, mix through.", "Spring onion and sesame on top."],
    why: "Uses leftovers; the fermented kimchi is good for the gut.",
  },
];

export type Wildcard = Recipe;
export const WILDCARDS: Wildcard[] = [
  { id: "sardines", name: "Sardines on sourdough", minutes: 6, for: ["easy"], art: { base: "toast", parts: ["fish", "tomato", "herbs"] }, kcal: 450, carbs: 40, protein: 28,
    why: "Omega-3, calcium from the bones and protein, on a toast you can make in minutes.",
    ingredients: ["1 tin sardines in olive oil", "2 slices sourdough", "1 tomato", "Lemon, chilli flakes, parsley"],
    steps: ["Toast the sourdough.", "Rub with the cut tomato.", "Lay on the sardines, squeeze lemon, add chilli and parsley."] },
  { id: "cottage-pancakes", name: "Cottage-cheese pancakes", minutes: 15, for: ["gym"], art: { base: "plate", parts: ["pancakes", "berries", "yoghurt"], sauce: "#a8526b" }, kcal: 480, carbs: 45, protein: 35,
    why: "Pancakes that are mostly protein: blend cottage cheese, eggs and oats.",
    ingredients: ["200 g cottage cheese", "2 eggs", "50 g oats", "Berries and yoghurt to top"],
    steps: ["Blend cottage cheese, eggs and oats until smooth.", "Cook small pancakes 2 min a side in a lightly oiled pan.", "Stack, top with yoghurt and berries."] },
  { id: "shakshuka", name: "Shakshuka", minutes: 20, for: ["easy", "rest"], art: { base: "pan", parts: ["tomato", "pepper", "egg", "herbs"], steam: true }, kcal: 420, carbs: 25, protein: 24,
    why: "Eggs poached in peppers and tomato: protein, iron and a lot of vegetables in one pan.",
    ingredients: ["1 tin chopped tomatoes", "1 pepper, 1 onion", "3 eggs", "Cumin, paprika, garlic", "Bread to dip"],
    steps: ["Soften onion and pepper 5 min with the spices.", "Add tomatoes, simmer 5 min.", "Make wells, crack in the eggs, cover 6–7 min.", "Herbs on top, bread on the side."] },
  { id: "lentil-stew", name: "Spanish lentil stew", minutes: 20, for: ["rest", "long"], art: { base: "pot", parts: ["lentils", "carrot", "potato", "herbs"], steam: true }, kcal: 520, carbs: 70, protein: 28,
    why: "Lentejas: iron, fibre and slow carbs, the way Spanish grandmothers fuel a week.",
    ingredients: ["1 jar cooked lentils (400 g)", "1 carrot, 1 potato, 1 onion", "Smoked paprika, garlic, bay leaf", "Optional: a little chorizo"],
    steps: ["Fry onion, garlic and chorizo 3 min.", "Add diced carrot and potato, paprika, bay and water; simmer 12 min.", "Stir in the lentils, heat through 3 min."] },
  { id: "choc-ricotta", name: "Dark chocolate, ricotta and berries", minutes: 3, for: ["rest"], art: { base: "plate", parts: ["yoghurt", "berries", "chocolate"] }, kcal: 380, carbs: 30, protein: 16,
    why: "A dessert with protein and antioxidants that still feels like a treat.",
    ingredients: ["150 g ricotta", "Handful of berries", "2 squares dark chocolate (70%+)", "Drizzle of honey"],
    steps: ["Spoon the ricotta into a bowl.", "Add berries and shaved chocolate.", "Finish with honey."] },
  { id: "acai", name: "Açaí bowl with granola", minutes: 5, for: ["quality", "long"], art: { base: "bowl", parts: ["acai", "banana", "berries", "oats"] }, kcal: 450, carbs: 75, protein: 10,
    why: "Fast carbs and antioxidants: a good snack after a morning run.",
    ingredients: ["1 frozen açaí pack", "1 frozen banana", "Splash of milk", "Granola and berries"],
    steps: ["Blend açaí, banana and milk until thick.", "Pour into a bowl.", "Top with granola and berries."] },
  { id: "falafel-plate", name: "Falafel, hummus and tabbouleh", minutes: 15, for: ["easy", "gym"], art: { base: "plate", parts: ["hummus", "falafel", "tomato", "herbs", "cucumber"], sauce: "#e8dcc0" }, kcal: 620, carbs: 60, protein: 24,
    why: "Chickpeas twice over: plant protein and carbs with lots of herbs.",
    ingredients: ["8 ready-made falafel", "Hummus", "Bulgur or couscous", "Parsley, mint, tomato, cucumber, lemon"],
    steps: ["Bake or air-fry the falafel 10 min.", "Pour boiling water over the couscous, cover 5 min.", "Toss with chopped herbs, tomato, cucumber and lemon.", "Plate with hummus."] },
];

export type City = "madrid" | "berlin" | "paris" | "london";
export const CITIES: { id: City; name: string }[] = [
  { id: "madrid", name: "Madrid" }, { id: "berlin", name: "Berlin" }, { id: "paris", name: "Paris" }, { id: "london", name: "London" },
];
export interface Spot { name: string; area: string; kind: string; try: string; why: string; query: string; art: Art }

/** Suggestions, not health guarantees: each place was checked to exist in December 2026. */
export const SPOTS: Record<City, Spot[]> = {
  madrid: [
    { name: "Honest Greens", area: "Castellana and across the city", kind: "Real-food market plates", try: "A market plate with chicken and two roasted sides", why: "Whole-food plates you build yourself; no added sugar on most of the menu.", query: "Honest Greens Paseo de la Castellana 89 Madrid", art: { base: "plate", parts: ["chicken", "potato", "greens", "hummus"] } },
    { name: "Mama Campo", area: "Chamberí", kind: "Healthy Spanish", try: "The marinated salmon poke with seaweed rice", why: "Traditional cooking made lighter, with good fish.", query: "Mama Campo Calle Trafalgar 22 Madrid", art: { base: "bowl", parts: ["rice", "salmon", "avocado", "greens"] } },
    { name: "La Hummuseria", area: "Chueca", kind: "Middle Eastern", try: "A hummus plate with falafel and salad", why: "Chickpea-based plates: plant protein and carbs together.", query: "La Hummuseria Calle Hernán Cortés 8 Madrid", art: { base: "plate", parts: ["hummus", "falafel", "tomato", "herbs"] } },
    { name: "Sushita Café", area: "Argüelles", kind: "Japanese", try: "Sashimi with a side of rice", why: "Lean fish and rice: light protein that won't sit heavy.", query: "Sushita Café Alberto Aguilera 52 Madrid", art: { base: "plate", parts: ["rice", "salmon", "cucumber", "sesame"] } },
    { name: "Pum Pum Café", area: "Lavapiés", kind: "Brunch", try: "Eggs with sourdough and avocado", why: "A proper brunch after a weekend long run.", query: "Pum Pum Café Calle Tribulete 6 Madrid", art: { base: "toast", parts: ["avocado", "egg", "herbs"] } },
  ],
  berlin: [
    { name: "Daluma", area: "Mitte, Weinbergsweg", kind: "Bowls and juices", try: "An açaí or protein bowl", why: "Berlin's original healthy bowl spot.", query: "Daluma Weinbergsweg 3 Berlin", art: { base: "bowl", parts: ["acai", "banana", "berries", "oats"] } },
    { name: "MA'LOA Poké Bowl", area: "Mitte and several more", kind: "Poke", try: "A salmon poke on rice", why: "Rice, fish and vegetables: easy carbs and protein.", query: "MA'LOA Poké Bowl Oranienburger Str. 7 Berlin", art: { base: "bowl", parts: ["rice", "salmon", "edamame", "avocado", "cucumber"] } },
    { name: "Beets & Roots", area: "Mitte and more", kind: "Bowls", try: "A grilled chicken bowl", why: "Fast and filling, with the protein front and centre.", query: "Beets & Roots Berlin Mitte", art: { base: "bowl", parts: ["quinoa", "chicken", "greens", "corn", "tomato"] } },
    { name: "The Klub Kitchen", area: "Mitte", kind: "Healthy café", try: "The dish of the day", why: "A small, healthy lunch kitchen with a changing menu.", query: "The Klub Kitchen Berlin Mitte", art: { base: "plate", parts: ["quinoa", "greens", "chickpeas", "tomato"] } },
    { name: "Flamingo Fresh Food Bar", area: "Mitte, near Friedrichstraße", kind: "Soups and lunch", try: "A soup with bread", why: "Daily soups: warming and light for an easy day.", query: "Flamingo Fresh Food Bar Neustädtische Kirchstraße 8 Berlin", art: { base: "pot", parts: ["lentils", "carrot", "herbs"], steam: true } },
  ],
  paris: [
    { name: "Wild & The Moon", area: "Marais and more", kind: "Plant-based café", try: "A protein bowl", why: "Gluten-free and plant-based bowls all over the city.", query: "Wild & The Moon 55 Rue Charlot Paris", art: { base: "bowl", parts: ["quinoa", "tofu", "greens", "avocado"] } },
    { name: "Mamé Kitchen", area: "8th, near the Champs-Élysées", kind: "Healthy lunch", try: "A balanced bowl", why: "Simple, balanced lunch dishes.", query: "Mamé Kitchen 40 rue de Ponthieu Paris", art: { base: "bowl", parts: ["rice", "chicken", "greens", "carrot"] } },
    { name: "Farmers", area: "9th", kind: "Seasonal", try: "A seasonal plate", why: "Short supply chains and seasonal produce.", query: "Farmers 40 Rue de Châteaudun Paris", art: { base: "plate", parts: ["potato", "greens", "egg", "tomato"] } },
    { name: "Açaí & You", area: "9th, Rue de Maubeuge", kind: "Açaí bowls", try: "A classic açaí bowl", why: "Fast carbs and fruit after a morning run.", query: "Açaí & You Rue de Maubeuge Paris", art: { base: "bowl", parts: ["acai", "banana", "berries", "oats"] } },
    { name: "Avocateria", area: "Bastille", kind: "Avocado kitchen", try: "Avocado toast with eggs", why: "Healthy fats and eggs for a steady brunch.", query: "Avocateria Bastille Paris", art: { base: "toast", parts: ["avocado", "egg", "tomato"] } },
  ],
  london: [
    { name: "Farmer J", area: "London Bridge, Holborn and more", kind: "Field trays", try: "A field tray with chicken and two sides", why: "Generous protein with grains and veg.", query: "Farmer J London Bridge", art: { base: "plate", parts: ["chicken", "rice", "greens", "carrot"] } },
    { name: "The Salad Project", area: "Several in central London", kind: "Salads and bowls", try: "A warm bowl with grains", why: "Big, fresh bowls built to fill you up.", query: "The Salad Project London", art: { base: "bowl", parts: ["quinoa", "chicken", "greens", "tomato", "avocado"] } },
    { name: "Itadaki Zen", area: "King's Cross", kind: "Vegan Japanese", try: "A rice set with vegetables", why: "Organic, plant-based Japanese: clean and light.", query: "Itadaki Zen King's Cross London", art: { base: "bowl", parts: ["rice", "tofu", "greens", "carrot", "sesame"] } },
    { name: "Farm Girl", area: "Notting Hill and more", kind: "Healthy brunch", try: "A brunch bowl with eggs", why: "A runners' brunch favourite.", query: "Farm Girl Notting Hill London", art: { base: "bowl", parts: ["egg", "avocado", "greens", "quinoa"] } },
    { name: "Tombo", area: "South Kensington", kind: "Japanese", try: "A poke bowl", why: "Light Japanese with plenty of fish.", query: "Tombo 29 Thurloe Place London", art: { base: "bowl", parts: ["rice", "salmon", "avocado", "cucumber", "edamame"] } },
  ],
};

/** What tonight's meal should prepare you for, from today's call and today's training. */
export function fuelFor(tone: string | undefined, trainedToday: { gym: boolean; longRun: boolean } ): FuelFor {
  if (trainedToday.gym) return "gym";
  if (tone === "push") return "quality";
  if (tone === "rest") return "rest";
  if (trainedToday.longRun) return "easy";
  return tone === "steady" ? "long" : "easy";
}
export const pickRecipe = (f: FuelFor, seed: number) => {
  const xs = RECIPES.filter((r) => r.for.includes(f) && r.minutes > 6);
  return xs[seed % xs.length] ?? RECIPES[0];
};
export const dayIndex = (d = new Date()) => Math.floor(d.getTime() / 864e5);
export const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
