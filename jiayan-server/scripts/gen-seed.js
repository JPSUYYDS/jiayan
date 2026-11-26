// 从原云端数据生成 seed.sql（一次性脚本，可保留作数据迁移参考）
const fs = require('fs')
const path = require('path')

const ingredients = [
  ['大米', '主食', 'g', 0.008, '充足'],
  ['八角', '干货', 'g', 0.1, '充足'],
  ['干辣椒', '干货', 'g', 0.08, '充足'],
  ['紫菜', '干货', 'g', 0.25, '充足'],
  ['五花肉', '肉类', 'g', 0.042, '充足'],
  ['排骨', '肉类', 'g', 0.055, '充足'],
  ['鸡翅中', '肉类', 'g', 0.032, '偏少'],
  ['土豆', '蔬菜', 'g', 0.005, '充足'],
  ['大蒜', '蔬菜', 'g', 0.016, '充足'],
  ['小葱', '蔬菜', 'g', 0.02, '充足'],
  ['油麦菜', '蔬菜', 'g', 0.008, '需采购'],
  ['生姜', '蔬菜', 'g', 0.02, '充足'],
  ['番茄', '蔬菜', 'g', 0.012, '充足'],
  ['鸡蛋', '蛋奶', 'g', 0.018, '充足'],
  ['冰糖', '调味', 'g', 0.02, '充足'],
  ['料酒', '调味', 'ml', 0.018, '充足'],
  ['生抽', '调味', 'ml', 0.03, '充足'],
  ['白糖', '调味', 'g', 0.012, '充足'],
  ['盐', '调味', 'g', 0.004, '充足'],
  ['老抽', '调味', 'ml', 0.028, '充足'],
  ['食用油', '调味', 'ml', 0.02, '充足'],
  ['香油', '调味', 'ml', 0.05, '充足'],
  ['香醋', '调味', 'ml', 0.02, '充足'],
  ['可乐', '饮品', 'ml', 0.008, '充足'],
]

const dishes = [
  {
    name: '红烧肉',
    category: '招牌热菜',
    price: 38,
    emoji: '🍖',
    gradient: 'linear-gradient(140deg,#F9C98F,#E2542C)',
    description: '五花肉小火慢炖 90 分钟，冰糖收汁，肥而不腻、甜咸微稠。',
    sold: 128,
    recipe: [
      { name: '五花肉', qty: 300 },
      { name: '冰糖', qty: 20 },
      { name: '生抽', qty: 15 },
      { name: '生姜', qty: 10 },
      { name: '八角', qty: 2 },
      { name: '料酒', qty: 15 },
    ],
  },
  {
    name: '糖醋排骨',
    category: '招牌热菜',
    price: 46,
    emoji: '🍗',
    gradient: 'linear-gradient(140deg,#F5B27A,#C93F1E)',
    description: '排骨先炸后烧，酸甜口、亮汁收得紧。',
    sold: 96,
    recipe: [
      { name: '排骨', qty: 400 },
      { name: '香醋', qty: 25 },
      { name: '白糖', qty: 30 },
      { name: '生姜', qty: 10 },
      { name: '料酒', qty: 15 },
    ],
  },
  {
    name: '可乐鸡翅',
    category: '招牌热菜',
    price: 32,
    emoji: '🍗',
    gradient: 'linear-gradient(140deg,#D8A277,#8C4A26)',
    description: '鸡翅中煎香后用可乐焖到浓稠，不用复杂调料也好吃。',
    sold: 74,
    recipe: [
      { name: '鸡翅中', qty: 300 },
      { name: '可乐', qty: 330 },
      { name: '生抽', qty: 15 },
      { name: '生姜', qty: 8 },
    ],
  },
  {
    name: '番茄炒蛋',
    category: '家常小炒',
    price: 18,
    emoji: '🍅',
    gradient: 'linear-gradient(140deg,#FFD08A,#EE6B3B)',
    description: '番茄出沙、蛋块嫩滑，一点糖提鲜，汤汁拌饭一绝。',
    sold: 210,
    recipe: [
      { name: '番茄', qty: 250 },
      { name: '鸡蛋', qty: 150 },
      { name: '食用油', qty: 15 },
      { name: '白糖', qty: 5 },
      { name: '盐', qty: 3 },
      { name: '小葱', qty: 5 },
    ],
  },
  {
    name: '酸辣土豆丝',
    category: '家常小炒',
    price: 14,
    emoji: '🥔',
    gradient: 'linear-gradient(140deg,#F7E2A8,#D9A93C)',
    description: '土豆丝手切更脆，白醋激香，干辣椒炝锅。',
    sold: 163,
    recipe: [
      { name: '土豆', qty: 300 },
      { name: '干辣椒', qty: 3 },
      { name: '香醋', qty: 15 },
      { name: '食用油', qty: 12 },
      { name: '盐', qty: 3 },
    ],
  },
  {
    name: '蒜蓉油麦菜',
    category: '家常小炒',
    price: 15,
    emoji: '🥬',
    gradient: 'linear-gradient(140deg,#BFE3A0,#5E9E4A)',
    description: '大火快炒，蒜香浓，脆嫩不出水。',
    sold: 141,
    recipe: [
      { name: '油麦菜', qty: 300 },
      { name: '大蒜', qty: 15 },
      { name: '食用油', qty: 12 },
      { name: '盐', qty: 3 },
    ],
  },
  {
    name: '紫菜蛋花汤',
    category: '汤羹',
    price: 10,
    emoji: '🥣',
    gradient: 'linear-gradient(140deg,#CFE6E4,#4E8A86)',
    description: '一碗清口的汤，出锅前点几滴香油。',
    sold: 88,
    recipe: [
      { name: '紫菜', qty: 5 },
      { name: '鸡蛋', qty: 50 },
      { name: '香油', qty: 3 },
      { name: '盐', qty: 2 },
      { name: '小葱', qty: 5 },
    ],
  },
  {
    name: '白米饭',
    category: '主食',
    price: 2,
    emoji: '🍚',
    gradient: 'linear-gradient(140deg,#F4F0E5,#CFC5B0)',
    description: '东北五常米，软硬适中，按碗计价。',
    sold: 420,
    recipe: [{ name: '大米', qty: 150 }],
  },
]

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'"

const ingRows = ingredients
  .map(([name, category, unit, price, stock]) =>
    `(${q(name)}, ${q(category)}, ${q(unit)}, ${price}, ${q(stock)})`
  )
  .join(',\n  ')

const dishRows = dishes
  .map((d) => {
    const recipe = JSON.stringify(d.recipe)
    return `(${q(d.name)}, ${q(d.category)}, ${d.price}, ${q(d.emoji)}, ${q(d.gradient)}, ${q(
      d.description
    )}, true, ${q(recipe)}::jsonb, ${d.sold})`
  })
  .join(',\n  ')

const sql = `-- 家宴点餐 · 初始数据（24 种食材 + 8 道菜）
-- 执行：psql -U jiayan -d jiayan -f sql/seed.sql
-- 可重复执行：用 ON CONFLICT 跳过已存在的食材

BEGIN;

INSERT INTO ingredients (name, category, unit, price, stock) VALUES
  ${ingRows}
ON CONFLICT (name) DO UPDATE
  SET category = EXCLUDED.category,
      unit     = EXCLUDED.unit,
      price    = EXCLUDED.price,
      stock    = EXCLUDED.stock;

INSERT INTO dishes (name, category, price, emoji, gradient, description, available, recipe, sold) VALUES
  ${dishRows};

COMMIT;
`

const outPath = path.join(__dirname, '..', 'sql', 'seed.sql')
fs.writeFileSync(outPath, sql, 'utf8')
console.log('已生成', outPath)
console.log('食材', ingredients.length, '条 / 菜品', dishes.length, '条')
