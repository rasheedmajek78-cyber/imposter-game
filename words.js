// Word bank for the Imposter game — three difficulty levels per word.
//
//   easy   = direct association ("Pizza" → "Italian")
//   medium = broader category   ("Pizza" → "Food")
//   hard   = indirect / contextual ("Pizza" → "Delivery")
//
// Rules every hint follows:
//  • one word (no spaces)
//  • never contains the secret word as a substring
//  • not a synonym
//  • 5–20 plausible words could fit (so the imposter has a direction but
//    still has to bluff a specific clue)

const WORDS = [
  // ── Animals ──────────────────────────────────────────────
  { word: "Elephant",   easy: "Safari",     medium: "Mammal",   hard: "Memory",     category: "Animals" },
  { word: "Penguin",    easy: "Antarctic",  medium: "Bird",     hard: "Tuxedo",     category: "Animals" },
  { word: "Dolphin",    easy: "Ocean",      medium: "Mammal",   hard: "Smart",      category: "Animals" },
  { word: "Kangaroo",   easy: "Australia",  medium: "Mammal",   hard: "Hop",        category: "Animals" },
  { word: "Octopus",    easy: "Underwater", medium: "Sea",      hard: "Ink",        category: "Animals" },
  { word: "Cheetah",    easy: "Savanna",    medium: "Cat",      hard: "Chase",      category: "Animals" },
  { word: "Giraffe",    easy: "Zoo",        medium: "Mammal",   hard: "Neck",       category: "Animals" },
  { word: "Hedgehog",   easy: "Garden",     medium: "Mammal",   hard: "Curl",       category: "Animals" },
  { word: "Crocodile",  easy: "River",      medium: "Reptile",  hard: "Tears",      category: "Animals" },
  { word: "Owl",        easy: "Nocturnal",  medium: "Bird",     hard: "Wisdom",     category: "Animals" },
  { word: "Squirrel",   easy: "Trees",      medium: "Animal",   hard: "Bury",       category: "Animals" },
  { word: "Panda",      easy: "China",      medium: "Bear",     hard: "Bamboo",     category: "Animals" },
  { word: "Peacock",    easy: "India",      medium: "Bird",     hard: "Vain",       category: "Animals" },
  { word: "Jellyfish",  easy: "Sting",      medium: "Sea",      hard: "Float",      category: "Animals" },
  { word: "Bat",        easy: "Cave",       medium: "Mammal",   hard: "Echo",       category: "Animals" },

  // ── Food ─────────────────────────────────────────────────
  { word: "Pizza",      easy: "Italian",    medium: "Food",     hard: "Delivery",   category: "Food" },
  { word: "Sushi",      easy: "Japanese",   medium: "Food",     hard: "Rice",       category: "Food" },
  { word: "Burger",     easy: "Fast",       medium: "Food",     hard: "Grill",      category: "Food" },
  { word: "Pancake",    easy: "Breakfast",  medium: "Food",     hard: "Stack",      category: "Food" },
  { word: "Spaghetti",  easy: "Sauce",      medium: "Pasta",    hard: "Twirl",      category: "Food" },
  { word: "Taco",       easy: "Mexican",    medium: "Food",     hard: "Shell",      category: "Food" },
  { word: "Popcorn",    easy: "Cinema",     medium: "Snack",    hard: "Pop",        category: "Food" },
  { word: "Chocolate",  easy: "Sweet",      medium: "Treat",    hard: "Brown",      category: "Food" },
  { word: "Pineapple",  easy: "Tropical",   medium: "Fruit",    hard: "Hawaii",     category: "Food" },
  { word: "Avocado",    easy: "Green",      medium: "Fruit",    hard: "Toast",      category: "Food" },
  { word: "Donut",      easy: "Glazed",     medium: "Pastry",   hard: "Hole",       category: "Food" },
  { word: "Ice Cream",  easy: "Dessert",    medium: "Cold",     hard: "Scoop",      category: "Food" },
  { word: "Cheese",     easy: "Dairy",      medium: "Food",     hard: "Aged",       category: "Food" },
  { word: "Watermelon", easy: "Summer",     medium: "Fruit",    hard: "Picnic",     category: "Food" },
  { word: "Pretzel",    easy: "Salty",      medium: "Snack",    hard: "Twist",      category: "Food" },

  // ── Sports ───────────────────────────────────────────────
  { word: "Basketball", easy: "Court",      medium: "Sport",    hard: "Dribble",    category: "Sports" },
  { word: "Soccer",     easy: "Pitch",      medium: "Sport",    hard: "Kick",       category: "Sports" },
  { word: "Tennis",     easy: "Wimbledon",  medium: "Sport",    hard: "Serve",      category: "Sports" },
  { word: "Boxing",     easy: "Ring",       medium: "Sport",    hard: "Punch",      category: "Sports" },
  { word: "Swimming",   easy: "Lane",       medium: "Water",    hard: "Stroke",     category: "Sports" },
  { word: "Golf",       easy: "Tee",        medium: "Sport",    hard: "Swing",      category: "Sports" },
  { word: "Surfing",    easy: "Wave",       medium: "Water",    hard: "Board",      category: "Sports" },
  { word: "Skiing",     easy: "Slope",      medium: "Snow",     hard: "Glide",      category: "Sports" },
  { word: "Bowling",    easy: "Alley",      medium: "Game",     hard: "Strike",     category: "Sports" },
  { word: "Cycling",    easy: "Tour",       medium: "Sport",    hard: "Pedal",      category: "Sports" },
  { word: "Baseball",   easy: "Diamond",    medium: "Sport",    hard: "Pitch",      category: "Sports" },
  { word: "Archery",    easy: "Target",     medium: "Sport",    hard: "Bow",        category: "Sports" },

  // ── Places ───────────────────────────────────────────────
  { word: "Beach",      easy: "Holiday",    medium: "Sand",     hard: "Tide",       category: "Places" },
  { word: "Mountain",   easy: "Hiking",     medium: "Peak",     hard: "Altitude",   category: "Places" },
  { word: "Desert",     easy: "Sand",       medium: "Hot",      hard: "Mirage",     category: "Places" },
  { word: "Airport",    easy: "Departure",  medium: "Travel",   hard: "Runway",     category: "Places" },
  { word: "Library",    easy: "Quiet",      medium: "Books",    hard: "Silence",    category: "Places" },
  { word: "Hospital",   easy: "Medical",    medium: "Healthcare", hard: "Bed",      category: "Places" },
  { word: "Castle",     easy: "Royal",      medium: "Old",      hard: "Stone",      category: "Places" },
  { word: "Volcano",    easy: "Lava",       medium: "Mountain", hard: "Erupt",      category: "Places" },
  { word: "Jungle",     easy: "Tropical",   medium: "Forest",   hard: "Vine",       category: "Places" },
  { word: "Museum",     easy: "History",    medium: "Exhibit",  hard: "Tour",       category: "Places" },
  { word: "Stadium",    easy: "Crowd",      medium: "Sport",    hard: "Seats",      category: "Places" },
  { word: "Cave",       easy: "Dark",       medium: "Underground", hard: "Damp",    category: "Places" },

  // ── Household ────────────────────────────────────────────
  { word: "Toothbrush", easy: "Bathroom",   medium: "Hygiene",  hard: "Bristles",   category: "Household" },
  { word: "Umbrella",   easy: "Rain",       medium: "Weather",  hard: "Folding",    category: "Household" },
  { word: "Pillow",     easy: "Bedroom",    medium: "Comfort",  hard: "Soft",       category: "Household" },
  { word: "Mirror",     easy: "Reflection", medium: "Glass",    hard: "Vanity",     category: "Household" },
  { word: "Candle",     easy: "Wax",        medium: "Light",    hard: "Flicker",    category: "Household" },
  { word: "Scissors",   easy: "Cutting",    medium: "Tool",     hard: "Pair",       category: "Household" },
  { word: "Blanket",    easy: "Warm",       medium: "Bed",      hard: "Cozy",       category: "Household" },
  { word: "Vacuum",     easy: "Cleaning",   medium: "Floor",    hard: "Suction",    category: "Household" },
  { word: "Fridge",     easy: "Kitchen",    medium: "Appliance", hard: "Chill",     category: "Household" },
  { word: "Television", easy: "Screen",     medium: "Entertainment", hard: "Remote", category: "Household" },
  { word: "Toaster",    easy: "Bread",      medium: "Kitchen",  hard: "Pop",        category: "Household" },
  { word: "Clock",      easy: "Time",       medium: "Wall",     hard: "Tick",       category: "Household" },

  // ── Jobs ─────────────────────────────────────────────────
  { word: "Firefighter", easy: "Emergency", medium: "Hero",     hard: "Truck",      category: "Jobs" },
  { word: "Teacher",    easy: "School",     medium: "Education", hard: "Chalk",     category: "Jobs" },
  { word: "Chef",       easy: "Kitchen",    medium: "Cooking",  hard: "Hat",        category: "Jobs" },
  { word: "Pilot",      easy: "Aviation",   medium: "Travel",   hard: "Cockpit",    category: "Jobs" },
  { word: "Doctor",     easy: "Professional", medium: "Healthcare", hard: "Patient", category: "Jobs" },
  { word: "Astronaut",  easy: "Space",      medium: "Explorer", hard: "Suit",       category: "Jobs" },
  { word: "Dentist",    easy: "Teeth",      medium: "Healthcare", hard: "Drill",    category: "Jobs" },
  { word: "Plumber",    easy: "Pipes",      medium: "Repair",   hard: "Wrench",     category: "Jobs" },
  { word: "Farmer",     easy: "Rural",      medium: "Agriculture", hard: "Crops",   category: "Jobs" },
  { word: "Magician",   easy: "Performer",  medium: "Show",     hard: "Trick",      category: "Jobs" },
  { word: "Detective",  easy: "Mystery",    medium: "Crime",    hard: "Magnify",    category: "Jobs" },
  { word: "Barber",     easy: "Grooming",   medium: "Hair",     hard: "Clippers",   category: "Jobs" },

  // ── Nature & Weather ─────────────────────────────────────
  { word: "Rainbow",    easy: "Colorful",   medium: "Sky",      hard: "Arc",        category: "Nature" },
  { word: "Thunder",    easy: "Storm",      medium: "Sound",    hard: "Clap",       category: "Nature" },
  { word: "Snowflake",  easy: "Winter",     medium: "Cold",     hard: "Unique",     category: "Nature" },
  { word: "Tornado",    easy: "Spiral",     medium: "Storm",    hard: "Funnel",     category: "Nature" },
  { word: "Waterfall",  easy: "Stream",     medium: "Water",    hard: "Falls",      category: "Nature" },
  { word: "Lightning",  easy: "Flash",      medium: "Storm",    hard: "Bolt",       category: "Nature" },
  { word: "Sunflower",  easy: "Yellow",     medium: "Flower",   hard: "Field",      category: "Nature" },
  { word: "Cactus",     easy: "Desert",     medium: "Plant",    hard: "Prickly",    category: "Nature" },
  { word: "Glacier",    easy: "Frozen",     medium: "Ice",      hard: "Slow",       category: "Nature" },
  { word: "Earthquake", easy: "Shake",      medium: "Disaster", hard: "Crack",      category: "Nature" },

  // ── Fantasy & Movies ─────────────────────────────────────
  { word: "Superhero",  easy: "Comic",      medium: "Cape",     hard: "Save",       category: "Fantasy" },
  { word: "Zombie",     easy: "Apocalypse", medium: "Undead",   hard: "Brain",      category: "Fantasy" },
  { word: "Vampire",    easy: "Gothic",     medium: "Night",    hard: "Blood",      category: "Fantasy" },
  { word: "Wizard",     easy: "Magic",      medium: "Fantasy",  hard: "Spell",      category: "Fantasy" },
  { word: "Pirate",     easy: "Treasure",   medium: "Sea",      hard: "Patch",      category: "Fantasy" },
  { word: "Robot",      easy: "Mechanical", medium: "Future",   hard: "Circuit",    category: "Fantasy" },
  { word: "Dinosaur",   easy: "Prehistoric", medium: "Extinct", hard: "Fossil",     category: "Fantasy" },
  { word: "Dragon",     easy: "Mythical",   medium: "Fantasy",  hard: "Scale",      category: "Fantasy" },
  { word: "Ghost",      easy: "Haunting",   medium: "Spooky",   hard: "White",      category: "Fantasy" },
  { word: "Mermaid",    easy: "Folklore",   medium: "Sea",      hard: "Tail",       category: "Fantasy" },
  { word: "Alien",      easy: "Space",      medium: "Foreign",  hard: "UFO",        category: "Fantasy" },
  { word: "Werewolf",   easy: "Moon",       medium: "Wolf",     hard: "Howl",       category: "Fantasy" },

  // ── Tech ─────────────────────────────────────────────────
  { word: "Smartphone", easy: "Pocket",     medium: "Device",   hard: "Touch",      category: "Tech" },
  { word: "Laptop",     easy: "Portable",   medium: "Computer", hard: "Lap",        category: "Tech" },
  { word: "Headphones", easy: "Audio",      medium: "Sound",    hard: "Ears",       category: "Tech" },
  { word: "Camera",     easy: "Photo",      medium: "Capture",  hard: "Click",      category: "Tech" },
  { word: "Drone",      easy: "Aerial",     medium: "Flying",   hard: "Buzz",       category: "Tech" },
  { word: "Keyboard",   easy: "Typing",     medium: "Computer", hard: "Keys",       category: "Tech" },
  { word: "Battery",    easy: "Power",      medium: "Energy",   hard: "Charge",     category: "Tech" },
  { word: "Joystick",   easy: "Gaming",     medium: "Control",  hard: "Thumb",      category: "Tech" },

  // ── Music ────────────────────────────────────────────────
  { word: "Guitar",     easy: "Music",      medium: "Instrument", hard: "Strings",  category: "Music" },
  { word: "Piano",      easy: "Classical",  medium: "Instrument", hard: "Black",    category: "Music" },
  { word: "Drums",      easy: "Rhythm",     medium: "Instrument", hard: "Sticks",   category: "Music" },
  { word: "Violin",     easy: "Orchestra",  medium: "Instrument", hard: "Bow",      category: "Music" },
  { word: "Microphone", easy: "Stage",      medium: "Sound",    hard: "Speak",      category: "Music" },
  { word: "Trumpet",    easy: "Brass",      medium: "Instrument", hard: "Blow",     category: "Music" },
  { word: "Saxophone",  easy: "Jazz",       medium: "Brass",    hard: "Reed",       category: "Music" },

  // ── Objects ──────────────────────────────────────────────
  { word: "Balloon",    easy: "Party",      medium: "Float",    hard: "Pop",        category: "Objects" },
  { word: "Rocket",     easy: "Launch",     medium: "Space",    hard: "Boost",      category: "Objects" },
  { word: "Treasure",   easy: "Gold",       medium: "Chest",    hard: "Hidden",     category: "Objects" },
  { word: "Snowman",    easy: "Winter",     medium: "Coal",     hard: "Frosty",     category: "Objects" },
  { word: "Skeleton",   easy: "Halloween",  medium: "Bones",    hard: "Skull",      category: "Objects" },
  { word: "Lighthouse", easy: "Coast",      medium: "Beacon",   hard: "Tower",      category: "Objects" },
  { word: "Compass",    easy: "Direction",  medium: "Navigation", hard: "Needle",   category: "Objects" },
  { word: "Anchor",     easy: "Ship",       medium: "Heavy",    hard: "Drop",       category: "Objects" },
  { word: "Telescope",  easy: "Stars",      medium: "Lens",     hard: "Far",        category: "Objects" },
  { word: "Hourglass",  easy: "Time",       medium: "Sand",     hard: "Grain",      category: "Objects" },
  { word: "Kite",       easy: "Wind",       medium: "Sky",      hard: "String",     category: "Objects" },
  { word: "Trophy",     easy: "Champion",   medium: "Award",    hard: "Shiny",      category: "Objects" },

  // ── Events ───────────────────────────────────────────────
  { word: "Birthday",   easy: "Celebration", medium: "Cake",    hard: "Candles",    category: "Events" },
  { word: "Wedding",    easy: "Ceremony",   medium: "Marriage", hard: "Ring",       category: "Events" },
  { word: "Halloween",  easy: "Costume",    medium: "Spooky",   hard: "Pumpkin",    category: "Events" },
  { word: "Christmas",  easy: "Festive",    medium: "Holiday",  hard: "Tree",       category: "Events" },
  { word: "Carnival",   easy: "Rides",      medium: "Fair",     hard: "Tickets",    category: "Events" },
  { word: "Concert",    easy: "Music",      medium: "Live",     hard: "Encore",     category: "Events" },

  // ── Vehicles ─────────────────────────────────────────────
  { word: "Submarine",  easy: "Naval",      medium: "Underwater", hard: "Periscope", category: "Vehicles" },
  { word: "Helicopter", easy: "Rotor",      medium: "Flying",   hard: "Blades",     category: "Vehicles" },
  { word: "Motorcycle", easy: "Highway",    medium: "Wheels",   hard: "Helmet",     category: "Vehicles" },
  { word: "Tractor",    easy: "Farm",       medium: "Vehicle",  hard: "Plow",       category: "Vehicles" },
  { word: "Ambulance",  easy: "Siren",      medium: "Emergency", hard: "Red",       category: "Vehicles" },
  { word: "Skateboard", easy: "Tricks",     medium: "Wheels",   hard: "Park",       category: "Vehicles" },
  { word: "Hot Air Balloon", easy: "Floating", medium: "Sky",   hard: "Basket",     category: "Vehicles" },
  { word: "Train",      easy: "Tracks",     medium: "Travel",   hard: "Whistle",    category: "Vehicles" },

  // ── Drinks ───────────────────────────────────────────────
  { word: "Coffee",     easy: "Morning",    medium: "Caffeine", hard: "Beans",      category: "Drinks" },
  { word: "Lemonade",   easy: "Citrus",     medium: "Drink",    hard: "Stand",      category: "Drinks" },
  { word: "Smoothie",   easy: "Blended",    medium: "Drink",    hard: "Fruit",      category: "Drinks" },
  { word: "Milkshake",  easy: "Diner",      medium: "Drink",    hard: "Straw",      category: "Drinks" },
  { word: "Tea",        easy: "British",    medium: "Hot",      hard: "Leaves",     category: "Drinks" },
  { word: "Juice",      easy: "Fruit",      medium: "Drink",    hard: "Squeeze",    category: "Drinks" },
  { word: "Soda",       easy: "Bubbles",    medium: "Cold",     hard: "Can",        category: "Drinks" },
  { word: "Wine",       easy: "Vineyard",   medium: "Bottle",   hard: "Glass",      category: "Drinks" },
  { word: "Beer",       easy: "Pub",        medium: "Bottle",   hard: "Foam",       category: "Drinks" },
  { word: "Champagne",  easy: "Celebrate",  medium: "Bubbles",  hard: "Pop",        category: "Drinks" },

  // ── More Animals ─────────────────────────────────────────
  { word: "Lion",       easy: "Pride",      medium: "Cat",      hard: "Roar",       category: "Animals" },
  { word: "Tiger",      easy: "Jungle",     medium: "Cat",      hard: "Stripes",    category: "Animals" },
  { word: "Zebra",      easy: "Safari",     medium: "Stripes",  hard: "Africa",     category: "Animals" },
  { word: "Hippo",      easy: "River",      medium: "Mammal",   hard: "Yawn",       category: "Animals" },
  { word: "Rhino",      easy: "Savanna",    medium: "Horn",     hard: "Charge",     category: "Animals" },
  { word: "Gorilla",    easy: "Jungle",     medium: "Ape",      hard: "Chest",      category: "Animals" },
  { word: "Monkey",     easy: "Tree",       medium: "Primate",  hard: "Banana",     category: "Animals" },
  { word: "Koala",      easy: "Australia",  medium: "Tree",     hard: "Sleep",      category: "Animals" },
  { word: "Sloth",      easy: "Slow",       medium: "Tree",     hard: "Lazy",       category: "Animals" },
  { word: "Snake",      easy: "Reptile",    medium: "Slither",  hard: "Charm",      category: "Animals" },
  { word: "Eagle",      easy: "Soar",       medium: "Bird",     hard: "Talon",      category: "Animals" },
  { word: "Parrot",     easy: "Tropical",   medium: "Bird",     hard: "Repeat",     category: "Animals" },
  { word: "Polar Bear", easy: "Arctic",     medium: "Predator", hard: "Ice",        category: "Animals" },
  { word: "Llama",      easy: "Andes",      medium: "Mammal",   hard: "Spit",       category: "Animals" },
  { word: "Walrus",     easy: "Arctic",     medium: "Tusk",     hard: "Blubber",    category: "Animals" },

  // ── More Food ────────────────────────────────────────────
  { word: "Bagel",      easy: "Bread",      medium: "Breakfast", hard: "Hole",      category: "Food" },
  { word: "Croissant",  easy: "French",     medium: "Pastry",   hard: "Flaky",      category: "Food" },
  { word: "Lobster",    easy: "Seafood",    medium: "Claws",    hard: "Bib",        category: "Food" },
  { word: "Salmon",     easy: "Fish",       medium: "Pink",     hard: "Stream",     category: "Food" },
  { word: "Mushroom",   easy: "Fungus",     medium: "Forest",   hard: "Cap",        category: "Food" },
  { word: "Waffle",     easy: "Breakfast",  medium: "Belgian",  hard: "Grid",       category: "Food" },
  { word: "Cookie",     easy: "Sweet",      medium: "Treat",    hard: "Chip",       category: "Food" },
  { word: "Hotdog",     easy: "Stadium",    medium: "Bun",      hard: "Relish",     category: "Food" },
  { word: "Fries",      easy: "Salty",      medium: "Potato",   hard: "Ketchup",    category: "Food" },
  { word: "Pasta",      easy: "Italian",    medium: "Noodle",   hard: "Pot",        category: "Food" },

  // ── More Sports ──────────────────────────────────────────
  { word: "Chess",      easy: "Board",      medium: "Strategy", hard: "Check",      category: "Sports" },
  { word: "Rugby",      easy: "Scrum",      medium: "Sport",    hard: "Oval",       category: "Sports" },
  { word: "Hockey",     easy: "Stick",      medium: "Ice",      hard: "Puck",       category: "Sports" },
  { word: "Badminton",  easy: "Net",        medium: "Racket",   hard: "Shuttle",    category: "Sports" },
  { word: "Gymnastics", easy: "Olympic",    medium: "Flexible", hard: "Mat",        category: "Sports" },
  { word: "Snowboard",  easy: "Slope",      medium: "Winter",   hard: "Edge",       category: "Sports" },
  { word: "Skating",    easy: "Ice",        medium: "Blade",    hard: "Spin",       category: "Sports" },

  // ── More Jobs ────────────────────────────────────────────
  { word: "Lawyer",     easy: "Court",      medium: "Suit",     hard: "Case",       category: "Jobs" },
  { word: "Judge",      easy: "Court",      medium: "Robe",     hard: "Gavel",      category: "Jobs" },
  { word: "Scientist",  easy: "Lab",        medium: "Research", hard: "Beaker",     category: "Jobs" },
  { word: "Engineer",   easy: "Design",     medium: "Build",    hard: "Blueprint",  category: "Jobs" },
  { word: "Mechanic",   easy: "Garage",     medium: "Repair",   hard: "Oil",        category: "Jobs" },
  { word: "Artist",     easy: "Creative",   medium: "Canvas",   hard: "Brush",      category: "Jobs" },
  { word: "Writer",     easy: "Author",     medium: "Pen",      hard: "Draft",      category: "Jobs" },
  { word: "Soldier",    easy: "Army",       medium: "Uniform",  hard: "Salute",     category: "Jobs" },
  { word: "Nurse",      easy: "Hospital",   medium: "Care",     hard: "Shift",      category: "Jobs" },

  // ── More Tech / Objects ─────────────────────────────────
  { word: "Bicycle",    easy: "Wheels",     medium: "Pedal",    hard: "Chain",      category: "Vehicles" },
  { word: "Scooter",    easy: "Urban",      medium: "Wheels",   hard: "Kick",       category: "Vehicles" },
  { word: "Taxi",       easy: "Yellow",     medium: "Hire",     hard: "Meter",      category: "Vehicles" },
  { word: "Bus",        easy: "Transport",  medium: "Route",    hard: "Stop",       category: "Vehicles" },
  { word: "Mouse",      easy: "Click",      medium: "Computer", hard: "Cursor",     category: "Tech" },
  { word: "Printer",    easy: "Office",     medium: "Paper",    hard: "Ink",        category: "Tech" },
  { word: "Monitor",    easy: "Display",    medium: "Computer", hard: "Pixel",      category: "Tech" },

  // ── More Household ──────────────────────────────────────
  { word: "Kettle",     easy: "Boil",       medium: "Kitchen",  hard: "Whistle",    category: "Household" },
  { word: "Hammer",     easy: "Tool",       medium: "Nail",     hard: "Pound",      category: "Household" },
  { word: "Broom",      easy: "Sweep",      medium: "Cleaning", hard: "Witch",      category: "Household" },
  { word: "Towel",      easy: "Dry",        medium: "Cotton",   hard: "Shower",     category: "Household" },
  { word: "Soap",       easy: "Wash",       medium: "Bubbles",  hard: "Bar",        category: "Household" },
  { word: "Key",        easy: "Lock",       medium: "Metal",    hard: "Pocket",     category: "Household" },
  { word: "Lamp",       easy: "Light",      medium: "Bulb",     hard: "Shade",      category: "Household" },
  { word: "Wallet",     easy: "Money",      medium: "Pocket",   hard: "Leather",    category: "Household" },
  { word: "Suitcase",   easy: "Travel",     medium: "Luggage",  hard: "Wheels",     category: "Household" },

  // ── More Places ─────────────────────────────────────────
  { word: "Park",       easy: "Bench",      medium: "Outdoor",  hard: "Swings",     category: "Places" },
  { word: "School",     easy: "Class",      medium: "Building", hard: "Bell",       category: "Places" },
  { word: "Restaurant", easy: "Menu",       medium: "Dining",   hard: "Reservation", category: "Places" },
  { word: "Bridge",     easy: "Cross",      medium: "Structure", hard: "Span",      category: "Places" },
  { word: "Mall",       easy: "Shopping",   medium: "Stores",   hard: "Coupon",     category: "Places" },

  // ── More Music ──────────────────────────────────────────
  { word: "Flute",      easy: "Wind",       medium: "Instrument", hard: "Breath",   category: "Music" },
  { word: "Cello",      easy: "Strings",    medium: "Orchestra", hard: "Sit",       category: "Music" },
  { word: "Harp",       easy: "Strings",    medium: "Pluck",    hard: "Angel",      category: "Music" },
];

module.exports = { WORDS };
