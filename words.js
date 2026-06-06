// Word bank for the Imposter game.
// Each entry: { word, hint, category }
//  - word: the secret word civilians see.
//  - hint: a MEDIUM-difficulty clue the imposter sees. It points to the right
//          ballpark (a class/property the word belongs to) WITHOUT giving the
//          word away — it fits several plausible words, so the imposter has a
//          direction but still has to bluff. Hints never contain the word.
//  - category: used only for display/grouping.

const WORDS = [
  // ── Animals ──────────────────────────────────────────────
  { word: "Elephant",   hint: "A large animal",     category: "Animals" },
  { word: "Penguin",    hint: "A kind of bird",     category: "Animals" },
  { word: "Dolphin",    hint: "An ocean animal",    category: "Animals" },
  { word: "Kangaroo",   hint: "An exotic animal",   category: "Animals" },
  { word: "Octopus",    hint: "An ocean animal",    category: "Animals" },
  { word: "Cheetah",    hint: "A wild cat",         category: "Animals" },
  { word: "Giraffe",    hint: "A zoo animal",       category: "Animals" },
  { word: "Hedgehog",   hint: "A small animal",     category: "Animals" },
  { word: "Crocodile",  hint: "A reptile",          category: "Animals" },
  { word: "Owl",        hint: "A kind of bird",     category: "Animals" },
  { word: "Squirrel",   hint: "A small animal",     category: "Animals" },
  { word: "Panda",      hint: "A zoo animal",       category: "Animals" },
  { word: "Peacock",    hint: "A kind of bird",     category: "Animals" },
  { word: "Jellyfish",  hint: "An ocean animal",    category: "Animals" },
  { word: "Bat",        hint: "A night creature",   category: "Animals" },

  // ── Food ─────────────────────────────────────────────────
  { word: "Pizza",      hint: "A savory meal",      category: "Food" },
  { word: "Sushi",      hint: "A type of dish",     category: "Food" },
  { word: "Burger",     hint: "Fast food",          category: "Food" },
  { word: "Pancake",    hint: "A breakfast food",   category: "Food" },
  { word: "Spaghetti",  hint: "A type of dish",     category: "Food" },
  { word: "Taco",       hint: "A type of dish",     category: "Food" },
  { word: "Popcorn",    hint: "A snack",            category: "Food" },
  { word: "Chocolate",  hint: "A sweet treat",      category: "Food" },
  { word: "Pineapple",  hint: "A fruit",            category: "Food" },
  { word: "Avocado",    hint: "A fruit or veg",     category: "Food" },
  { word: "Donut",      hint: "A sweet treat",      category: "Food" },
  { word: "Ice Cream",  hint: "A dessert",          category: "Food" },
  { word: "Cheese",     hint: "A dairy food",       category: "Food" },
  { word: "Watermelon", hint: "A fruit",            category: "Food" },
  { word: "Pretzel",    hint: "A snack",            category: "Food" },

  // ── Sports ───────────────────────────────────────────────
  { word: "Basketball", hint: "A team sport",       category: "Sports" },
  { word: "Soccer",     hint: "A team sport",       category: "Sports" },
  { word: "Tennis",     hint: "A racket game",      category: "Sports" },
  { word: "Boxing",     hint: "A combat sport",     category: "Sports" },
  { word: "Swimming",   hint: "A water sport",      category: "Sports" },
  { word: "Golf",       hint: "An outdoor sport",   category: "Sports" },
  { word: "Surfing",    hint: "A water sport",      category: "Sports" },
  { word: "Skiing",     hint: "A winter sport",     category: "Sports" },
  { word: "Bowling",    hint: "An indoor game",     category: "Sports" },
  { word: "Cycling",    hint: "An outdoor sport",   category: "Sports" },
  { word: "Baseball",   hint: "A team sport",       category: "Sports" },
  { word: "Archery",    hint: "A target sport",     category: "Sports" },

  // ── Places ───────────────────────────────────────────────
  { word: "Beach",      hint: "A holiday spot",     category: "Places" },
  { word: "Mountain",   hint: "A natural place",    category: "Places" },
  { word: "Desert",     hint: "A natural place",    category: "Places" },
  { word: "Airport",    hint: "A public place",     category: "Places" },
  { word: "Library",    hint: "A public building",  category: "Places" },
  { word: "Hospital",   hint: "A public building",  category: "Places" },
  { word: "Castle",     hint: "An old building",    category: "Places" },
  { word: "Volcano",    hint: "A natural place",    category: "Places" },
  { word: "Jungle",     hint: "A natural place",    category: "Places" },
  { word: "Museum",     hint: "A public building",  category: "Places" },
  { word: "Stadium",    hint: "A public place",     category: "Places" },
  { word: "Cave",       hint: "A natural place",    category: "Places" },

  // ── Household ────────────────────────────────────────────
  { word: "Toothbrush", hint: "A bathroom item",    category: "Household" },
  { word: "Umbrella",   hint: "An everyday item",   category: "Household" },
  { word: "Pillow",     hint: "A bedroom item",     category: "Household" },
  { word: "Mirror",     hint: "A household item",   category: "Household" },
  { word: "Candle",     hint: "A household item",   category: "Household" },
  { word: "Scissors",   hint: "A handy tool",       category: "Household" },
  { word: "Blanket",    hint: "A bedroom item",     category: "Household" },
  { word: "Vacuum",     hint: "A cleaning item",    category: "Household" },
  { word: "Fridge",     hint: "A kitchen appliance", category: "Household" },
  { word: "Television", hint: "An electronic device", category: "Household" },
  { word: "Toaster",    hint: "A kitchen appliance", category: "Household" },
  { word: "Clock",      hint: "A household item",   category: "Household" },

  // ── Jobs ─────────────────────────────────────────────────
  { word: "Firefighter", hint: "An emergency job",  category: "Jobs" },
  { word: "Teacher",    hint: "A school job",       category: "Jobs" },
  { word: "Chef",       hint: "A kitchen job",      category: "Jobs" },
  { word: "Pilot",      hint: "A travel job",       category: "Jobs" },
  { word: "Doctor",     hint: "A medical job",      category: "Jobs" },
  { word: "Astronaut",  hint: "An adventurous job", category: "Jobs" },
  { word: "Dentist",    hint: "A medical job",      category: "Jobs" },
  { word: "Plumber",    hint: "A repair job",       category: "Jobs" },
  { word: "Farmer",     hint: "An outdoor job",     category: "Jobs" },
  { word: "Magician",   hint: "A performer",        category: "Jobs" },
  { word: "Detective",  hint: "A crime-solving job", category: "Jobs" },
  { word: "Barber",     hint: "A grooming job",     category: "Jobs" },

  // ── Nature & Weather ─────────────────────────────────────
  { word: "Rainbow",    hint: "A weather sight",    category: "Nature" },
  { word: "Thunder",    hint: "A storm thing",      category: "Nature" },
  { word: "Snowflake",  hint: "A winter thing",     category: "Nature" },
  { word: "Tornado",    hint: "A weather event",    category: "Nature" },
  { word: "Waterfall",  hint: "A natural feature",  category: "Nature" },
  { word: "Lightning",  hint: "A storm thing",      category: "Nature" },
  { word: "Sunflower",  hint: "A type of plant",    category: "Nature" },
  { word: "Cactus",     hint: "A type of plant",    category: "Nature" },
  { word: "Glacier",    hint: "Made of ice",        category: "Nature" },
  { word: "Earthquake", hint: "A natural event",    category: "Nature" },

  // ── Fantasy & Movies ─────────────────────────────────────
  { word: "Superhero",  hint: "A fictional character", category: "Fantasy" },
  { word: "Zombie",     hint: "A scary character",  category: "Fantasy" },
  { word: "Vampire",    hint: "A scary character",  category: "Fantasy" },
  { word: "Wizard",     hint: "A magical character", category: "Fantasy" },
  { word: "Pirate",     hint: "An adventure character", category: "Fantasy" },
  { word: "Robot",      hint: "A sci-fi thing",     category: "Fantasy" },
  { word: "Dinosaur",   hint: "A prehistoric thing", category: "Fantasy" },
  { word: "Dragon",     hint: "A mythical creature", category: "Fantasy" },
  { word: "Ghost",      hint: "A spooky thing",     category: "Fantasy" },
  { word: "Mermaid",    hint: "A mythical creature", category: "Fantasy" },
  { word: "Alien",      hint: "A sci-fi thing",     category: "Fantasy" },
  { word: "Werewolf",   hint: "A scary character",  category: "Fantasy" },

  // ── Tech ─────────────────────────────────────────────────
  { word: "Smartphone", hint: "An electronic device", category: "Tech" },
  { word: "Laptop",     hint: "An electronic device", category: "Tech" },
  { word: "Headphones", hint: "A tech gadget",      category: "Tech" },
  { word: "Camera",     hint: "A tech gadget",      category: "Tech" },
  { word: "Drone",      hint: "A tech gadget",      category: "Tech" },
  { word: "Keyboard",   hint: "A computer part",    category: "Tech" },
  { word: "Battery",    hint: "A power source",     category: "Tech" },
  { word: "Joystick",   hint: "A gaming gadget",    category: "Tech" },

  // ── Music ────────────────────────────────────────────────
  { word: "Guitar",     hint: "A musical instrument", category: "Music" },
  { word: "Piano",      hint: "A musical instrument", category: "Music" },
  { word: "Drums",      hint: "A musical instrument", category: "Music" },
  { word: "Violin",     hint: "A musical instrument", category: "Music" },
  { word: "Microphone", hint: "A music gadget",     category: "Music" },
  { word: "Trumpet",    hint: "A musical instrument", category: "Music" },
  { word: "Saxophone",  hint: "A musical instrument", category: "Music" },

  // ── Objects ──────────────────────────────────────────────
  { word: "Balloon",    hint: "A party item",       category: "Objects" },
  { word: "Rocket",     hint: "Flies up high",      category: "Objects" },
  { word: "Treasure",   hint: "Something valuable",  category: "Objects" },
  { word: "Snowman",    hint: "A winter thing",     category: "Objects" },
  { word: "Skeleton",   hint: "A spooky thing",     category: "Objects" },
  { word: "Lighthouse", hint: "Found by the sea",   category: "Objects" },
  { word: "Compass",    hint: "A travel tool",      category: "Objects" },
  { word: "Anchor",     hint: "A boat thing",       category: "Objects" },
  { word: "Telescope",  hint: "A viewing tool",     category: "Objects" },
  { word: "Hourglass",  hint: "Measures time",      category: "Objects" },
  { word: "Kite",       hint: "Flies in the sky",   category: "Objects" },
  { word: "Trophy",     hint: "A prize",            category: "Objects" },

  // ── Events ───────────────────────────────────────────────
  { word: "Birthday",   hint: "A celebration",      category: "Events" },
  { word: "Wedding",    hint: "A celebration",      category: "Events" },
  { word: "Halloween",  hint: "A holiday",          category: "Events" },
  { word: "Christmas",  hint: "A holiday",          category: "Events" },
  { word: "Carnival",   hint: "A fun event",        category: "Events" },
  { word: "Concert",    hint: "A live event",       category: "Events" },

  // ── Vehicles ─────────────────────────────────────────────
  { word: "Submarine",  hint: "A vehicle",          category: "Vehicles" },
  { word: "Helicopter", hint: "An aircraft",        category: "Vehicles" },
  { word: "Motorcycle", hint: "A road vehicle",     category: "Vehicles" },
  { word: "Tractor",    hint: "A work vehicle",     category: "Vehicles" },
  { word: "Ambulance",  hint: "An emergency vehicle", category: "Vehicles" },
  { word: "Skateboard", hint: "A way to roll",      category: "Vehicles" },
  { word: "Hot Air Balloon", hint: "Floats up high", category: "Vehicles" },
  { word: "Train",      hint: "Public transport",   category: "Vehicles" },

  // ── Drinks ───────────────────────────────────────────────
  { word: "Coffee",     hint: "A drink",            category: "Drinks" },
  { word: "Lemonade",   hint: "A cold drink",       category: "Drinks" },
  { word: "Smoothie",   hint: "A cold drink",       category: "Drinks" },
  { word: "Milkshake",  hint: "A sweet drink",      category: "Drinks" },
];

module.exports = { WORDS };
