// RatRace Tracker — довідники челенджу.
// Ключі мають збігатися з supabase/01_schema.sql (skill_keys, outpost_keys).

window.RR = window.RR || {};

// 35 навичок Build 42: [ключ, назва в грі, підказка українською]
RR.SKILL_GROUPS = [
  { name: 'Ближній бій', skills: [
    ['axe', 'Axe', 'Сокира'],
    ['long_blunt', 'Long Blunt', 'Довга дробильна'],
    ['short_blunt', 'Short Blunt', 'Коротка дробильна'],
    ['long_blade', 'Long Blade', 'Довгий клинок'],
    ['short_blade', 'Short Blade', 'Короткий клинок'],
    ['spear', 'Spear', 'Спис'],
    ['maintenance', 'Maintenance', 'Обслуговування'],
  ]},
  { name: 'Вогнепальна', skills: [
    ['aiming', 'Aiming', 'Прицілювання'],
    ['reloading', 'Reloading', 'Перезаряджання'],
  ]},
  { name: 'Ремесло', skills: [
    ['carpentry', 'Carpentry', 'Теслярство'],
    ['carving', 'Carving', 'Різьблення'],
    ['cooking', 'Cooking', 'Кулінарія'],
    ['electrical', 'Electrical', 'Електрика'],
    ['glassmaking', 'Glassmaking', 'Склоробство'],
    ['knapping', 'Knapping', 'Обробка каменю'],
    ['masonry', 'Masonry', 'Мурування'],
    ['blacksmithing', 'Blacksmithing', 'Ковальство'],
    ['mechanics', 'Mechanics', 'Механіка'],
    ['pottery', 'Pottery', 'Гончарство'],
    ['tailoring', 'Tailoring', 'Кравецтво'],
    ['welding', 'Welding', 'Зварювання'],
  ]},
  { name: 'Виживання', skills: [
    ['fishing', 'Fishing', 'Риболовля'],
    ['foraging', 'Foraging', 'Збиральництво'],
    ['tracking', 'Tracking', 'Вистежування'],
    ['trapping', 'Trapping', 'Пастки'],
    ['first_aid', 'First Aid', 'Перша допомога'],
  ]},
  { name: 'Фізичні', skills: [
    ['fitness', 'Fitness', 'Витривалість'],
    ['strength', 'Strength', 'Сила'],
    ['lightfooted', 'Lightfooted', 'Легкий крок'],
    ['nimble', 'Nimble', 'Спритність'],
    ['running', 'Running', 'Біг'],
    ['sneaking', 'Sneaking', 'Скритність'],
  ]},
  { name: 'Фермерство', skills: [
    ['agriculture', 'Agriculture', 'Землеробство'],
    ['animal_care', 'Animal Care', 'Догляд за тваринами'],
    ['butchering', 'Butchering', 'Оброблення туш'],
  ]},
];

// 13 аванпостів: [ключ, назва]
RR.OUTPOSTS = [
  ['louisville', 'Louisville: церква біля блокпосту'],
  ['irvington', 'Irvington: церква'],
  ['brandenburg', 'Brandenburg: церква'],
  ['muldraugh', 'Muldraugh: церква'],
  ['west_point', 'West Point: південна церква біля поліцейського відділку'],
  ['rosewood', 'Rosewood: церква'],
  ['march_ridge', 'March Ridge: церква'],
  ['ekron', 'Ekron: церква'],
  ['riverside', 'Riverside: церква'],
  ['valley_station', 'Valley Station: церква'],
  ['echo_creek', 'Echo Creek: церква'],
  ['fallas_lake', 'Fallas Lake: церква'],
  ['military_base', 'Hog Wallow Forest Military Base (повна зачистка до найнижчого рівня)'],
];

// 5 вимог до аванпосту: [ключ у JSON, текст]
RR.REQUIREMENTS = [
  ['cleared', 'Територія повністю зачищена'],
  ['bed', 'Ліжко «Good Quality»'],
  ['perimeter', 'Периметр закритий / забарикадований'],
  ['water_power', 'Умивальник від колектора дощової води + робочий генератор'],
  ['food_car', '5000+ ккал їжі, що не псується, + запасний справний автомобіль'],
];

RR.GOALS = { kills: 1000000, skills: 35, outposts: 13 };
