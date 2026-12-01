// Historical notes shown when the player examines landmarks. Each entry separates
// what is documented from where the game uses artistic interpretation.
export interface Lore { kicker: string; title: string; body: string[]; note?: string; }

export const LORE: Record<string, Lore> = {
  stupa: {
    kicker: 'Landmark', title: 'The Maha Thupa',
    body: [
      'The great stupa of this region is inspired by the Ruwanwelisaya (Mahathupa) in Anuradhapura, begun by King Dutugamunu (Dutthagamani) in the 2nd century BCE.',
      'Sri Lankan chronicles describe its dome as "bubble-shaped" (bubbulakara). A stupa enshrines relics and is circumambulated clockwise by devotees as an act of veneration.',
      'From bottom to top: the three basal rings (pesa valalu), the dome (garbha), the square chamber (hataras kotuwa), the cylinder (devata kotuwa), the spire (kota) and the pinnacle.',
    ],
    note: 'The real Ruwanwelisaya stands about 100 m tall; this stupa is scaled down for the demo region. Its gilded pinnacle and plaster finish are artistic interpretations.',
  },
  elephantWall: {
    kicker: 'Architecture', title: 'The Elephant Wall',
    body: [
      'The terrace of the Ruwanwelisaya is famously enclosed by a wall of sculpted elephants (hatthi pakara) that appear to support the sacred platform on their backs.',
      'In Buddhist symbolism the elephant is associated with strength, steadiness and royal patronage.',
    ],
    note: 'The number and spacing of elephants here is simplified.',
  },
  vahalkada: {
    kicker: 'Architecture', title: 'Vahalkada Frontispiece',
    body: [
      'Vahalkadas are frontispieces built against the base of a stupa at the four cardinal points, decorated with horizontal bands of carving and stelae crowned with animal figures.',
      'Fine early examples survive at the Kantaka Chetiya in Mihintale, and vahalkadas also stand at the great stupas of Anuradhapura.',
    ],
    note: 'The carvings here are simplified, stylised forms.',
  },
  moonstone: {
    kicker: 'Carved stone', title: 'Sandakada Pahana (Moonstone)',
    body: [
      'A semicircular carved threshold stone placed at the foot of the steps of important buildings — a distinctive creation of Sri Lankan art.',
      'Anuradhapura-period moonstones show concentric bands: an outer ring of flames, a procession of elephants, horses, lions and bulls, a foliage scroll, a row of geese (hamsa), and a lotus at the centre.',
      'One common interpretation reads the bands as the journey from worldly existence towards the lotus of enlightenment, though scholars debate their exact meaning.',
    ],
  },
  guardstone: {
    kicker: 'Carved stone', title: 'Muragala (Guardstone)',
    body: [
      'Guardstones flank the steps of shrines. The finest Anuradhapura examples show a Naga king with a cobra hood, holding a vase of plenty (purna ghata) and a flowering branch.',
      'They were believed to protect the building and to bring prosperity.',
    ],
  },
  bodhi: {
    kicker: 'Sacred tree', title: 'The Bodhi Tree Shrine',
    body: [
      'The Jaya Sri Maha Bodhi in Anuradhapura grew from a branch of the tree under which the Buddha attained enlightenment. The chronicles record that it was brought by the nun Sanghamitta and planted in the 3rd century BCE (traditionally 288 BCE).',
      'It is regarded as one of the oldest living human-planted trees with a recorded planting date. Shrines around Bodhi trees (bodhighara) enclose them with terraces and railings for worship.',
      'Notice the heart-shaped leaves with long "drip tips" — characteristic of the sacred fig, Ficus religiosa.',
    ],
    note: 'This tree is a representation inspired by Bodhi shrines; it is not a reproduction of the real shrine.',
  },
  imageHouse: {
    kicker: 'Shrine', title: 'Image House (Patimaghara)',
    body: [
      'Image houses sheltered statues of the Buddha. Anuradhapura buildings typically combined stone plinths, steps and pillars with brick walls and timber superstructures roofed in clay tiles.',
      'The seated statue here is inspired by the Samadhi Statue (c. 4th century CE), which shows the Buddha in meditation, hands resting in the dhyana mudra.',
    ],
    note: 'The timber and roof forms are reconstructions; few ancient roofs survive, so their exact appearance is interpreted from stone foundations, carvings and later traditions.',
  },
  uposatha: {
    kicker: 'Monastic hall', title: 'Uposatha Hall',
    body: [
      'Monks gathered in an uposathaghara to recite the monastic code on full-moon and new-moon days.',
      'The famous Lovamahapaya ("Brazen Palace") in Anuradhapura was such a building: about 1,600 stone pillars still mark its site, and the chronicles describe a multi-storey timber structure once roofed with copper-bronze tiles.',
    ],
    note: 'This hall is a smaller, single-storey interpretation.',
  },
  pond: {
    kicker: 'Hydraulic architecture', title: 'Stone Bathing Pond',
    body: [
      'Inspired by the Kuttam Pokuna ("Twin Ponds") of the Abhayagiri monastery — finely cut stone tanks with stepped sides, fed by underground channels through a filtering chamber.',
      'A carved five-hooded Naga near the inlet was thought to guard the water.',
    ],
  },
  sluice: {
    kicker: 'Irrigation', title: 'Bisokotuwa (Valve Pit)',
    body: [
      'Ancient Sri Lankan engineers invented the bisokotuwa: a brick- or stone-lined pit set into the reservoir bund that regulated the outflow of water, reducing pressure at the sluice.',
      'It has been in use since at least the 3rd century BCE, and is often compared to the modern valve tower.',
      'Press the interaction key again here to raise or lower the sluice gate and watch the canal respond.',
    ],
  },
  wewa: {
    kicker: 'Irrigation', title: 'Wewa (Reservoir)',
    body: [
      'Anuradhapura depended on great man-made reservoirs. The Basawakkulama (Abhaya Wewa) is attributed to King Pandukabhaya (4th century BCE), and the Tissa Wewa to King Devanampiya Tissa (3rd century BCE).',
      'Wewas stored monsoon rain for the dry season and fed a network of canals that watered the paddy fields — the backbone of the kingdom\'s prosperity.',
    ],
    note: 'This reservoir\'s name is inspired by Tissa Wewa; its shape and size are designed for the demo.',
  },
  paddy: {
    kicker: 'Agriculture', title: 'Paddy Fields (Kumbura)',
    body: [
      'Rice cultivation shaped village life. Fields were divided into plots by earthen ridges (niyara) and watered through small channels from the reservoir.',
      'Farmers watched over ripening crops from raised huts (pela) to scare away birds, elephants and wild boar.',
    ],
  },
  pela: {
    kicker: 'Agriculture', title: 'Watch Hut (Pela)',
    body: [
      'A watch hut on stilts lets a farmer guard the crop by day and night — a sight still common in Sri Lanka\'s dry zone today.',
    ],
  },
  village: {
    kicker: 'Daily life', title: 'Village Houses',
    body: [
      'Village houses were built of wattle-and-daub: a frame of timber and sticks plastered with clay, with floors finished in clay and cow dung, and roofs thatched with paddy straw or woven coconut fronds (cadjan).',
      'A raised verandah (pila) served as a place to sit, work and receive guests.',
    ],
    note: 'Domestic buildings rarely survive archaeologically; these houses follow long-lived traditional forms.',
  },
  well: {
    kicker: 'Daily life', title: 'Village Well (Lindha)',
    body: [
      'Wells supplied drinking water. Many used a well sweep — a long counter-weighted pole on a pivot — to lift water with little effort.',
      'Press the interaction key again to draw water.',
    ],
  },
  atuwa: {
    kicker: 'Daily life', title: 'Granary (Atuwa)',
    body: ['Raised granaries stored the harvested paddy, kept off the ground to protect it from damp and rodents.'],
  },
  mortar: {
    kicker: 'Daily life', title: 'Rice Mortar (Vangediya)',
    body: ['Paddy was husked by pounding it in a wooden mortar with a long pestle (mol gaha), often by two people pounding in rhythm.'],
  },
  market: {
    kicker: 'Trade', title: 'Village Market',
    body: [
      'Ancient Sri Lanka traded with India, the Mediterranean world, Persia and China. Pepper, gems, pearls, ivory and fine cloth passed through ports such as Mantai.',
      'At village level, markets exchanged clay pots, rice, coconuts, spices, jaggery, betel and cloth.',
    ],
  },
  inscription: {
    kicker: 'Inscription', title: 'Stone Inscription',
    body: [
      'Thousands of early inscriptions in the Brahmi script survive across Sri Lanka, many recording the donation of caves, land or water rights to the monastic community.',
      'They are among the earliest written records of the Sinhala language.',
    ],
    note: 'The characters on this stone are decorative and do not spell real words.',
  },
  royalGarden: {
    kicker: 'Royal landscape', title: 'Royal Pleasure Garden',
    body: [
      'Inspired by the Ranmasu Uyana beside Tissa Wewa — royal gardens built among great boulders, with pools, pavilions and channels fed from the reservoir.',
      'Nearby, at Isurumuniya, a famous rock relief shows elephants playing in water.',
    ],
  },
  elephantRelief: {
    kicker: 'Rock art', title: 'Bathing Elephants Relief',
    body: ['Carved into the living rock beside the water, these elephants recall the reliefs at Isurumuniya, near Tissa Wewa, dating to the Anuradhapura period.'],
    note: 'This relief is an original simplified interpretation.',
  },
  hillStupa: {
    kicker: 'Landmark', title: 'Hill Shrine',
    body: [
      'Small stupas crowned many rocky hills, such as at Mihintale, where tradition says Arahat Mahinda met King Devanampiya Tissa and introduced Buddhism to the island in the 3rd century BCE.',
      'From here you can see the great stupa and the reservoir across the plain.',
    ],
  },
  kuti: {
    kicker: 'Monastic life', title: 'Monk\'s Dwelling (Kuti)',
    body: ['Monks lived simply in small cells within the monastery or in forest hermitages, devoting their days to meditation, study and teaching.'],
  },
  sakmana: {
    kicker: 'Monastic life', title: 'Walking Meditation Path (Sakmana)',
    body: ['Raised, paved walkways were built for walking meditation — at forest monasteries such as Ritigala and Arankele they are laid with long, straight stone slabs.'],
  },
  bridge: {
    kicker: 'Roads', title: 'Stone Slab Bridge',
    body: ['Long granite slabs laid on stone piers carried roads across streams; remains of such bridges survive near Anuradhapura, e.g. across the Malwathu Oya.'],
  },
  canal: {
    kicker: 'Irrigation', title: 'Irrigation Canal (Ela)',
    body: ['Canals carried reservoir water to the fields. Some ancient canals, like the Jaya Ganga, ran for many kilometres with an astonishingly gentle, precise gradient.'],
  },
  lamp: {
    kicker: 'Devotion', title: 'Oil Lamp',
    body: ['Clay lamps burning coconut oil are offered at shrines as a symbol of the light of wisdom dispelling darkness.'],
  },
  potter: {
    kicker: 'Crafts', title: 'Clay Pots',
    body: ['Terracotta pots of many shapes were used for cooking, storing water and grain, and carrying water from wells and tanks.'],
  },
};

export const LOADING_TIPS = [
  'The Anuradhapura Kingdom flourished for over a thousand years, from the 4th century BCE to the 11th century CE.',
  'Sri Lanka\'s ancient engineers built thousands of reservoirs — many are still in use today.',
  'Walk clockwise around a stupa, as pilgrims have done for more than two thousand years.',
  'Look for carved moonstones at the foot of shrine steps.',
  'Press E (or the E button) near glowing points of interest to learn their history.',
  'Press M to open the world map.',
];
