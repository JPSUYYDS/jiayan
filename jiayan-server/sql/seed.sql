-- 家宴菜谱 · 初始数据（示例家庭：24 种食材 + 8 道菜）
-- 用途：游客可浏览的公开示例菜单（微信审核要求游客能浏览），也作为新建菜谱的参考
-- 可重复执行：ON CONFLICT 去重
-- 注意：示例家庭用显式 id=1 插入，序列不会推进，docker-init.sh 会在 seed 后执行 setval 修正

BEGIN;

INSERT INTO families (id, name, invite_code, is_demo) VALUES
  (1, '示例家庭', 'DEMO2024', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO ingredients (family_id, name, category, unit, price, stock) VALUES
  (1, '大米', '主食', 'g', 0.008, '充足'),
  (1, '八角', '干货', 'g', 0.1, '充足'),
  (1, '干辣椒', '干货', 'g', 0.08, '充足'),
  (1, '紫菜', '干货', 'g', 0.25, '充足'),
  (1, '五花肉', '肉类', 'g', 0.042, '充足'),
  (1, '排骨', '肉类', 'g', 0.055, '充足'),
  (1, '鸡翅中', '肉类', 'g', 0.032, '偏少'),
  (1, '土豆', '蔬菜', 'g', 0.005, '充足'),
  (1, '大蒜', '蔬菜', 'g', 0.016, '充足'),
  (1, '小葱', '蔬菜', 'g', 0.02, '充足'),
  (1, '油麦菜', '蔬菜', 'g', 0.008, '需采购'),
  (1, '生姜', '蔬菜', 'g', 0.02, '充足'),
  (1, '番茄', '蔬菜', 'g', 0.012, '充足'),
  (1, '鸡蛋', '蛋奶', 'g', 0.018, '充足'),
  (1, '冰糖', '调味', 'g', 0.02, '充足'),
  (1, '料酒', '调味', 'ml', 0.018, '充足'),
  (1, '生抽', '调味', 'ml', 0.03, '充足'),
  (1, '白糖', '调味', 'g', 0.012, '充足'),
  (1, '盐', '调味', 'g', 0.004, '充足'),
  (1, '老抽', '调味', 'ml', 0.028, '充足'),
  (1, '食用油', '调味', 'ml', 0.02, '充足'),
  (1, '香油', '调味', 'ml', 0.05, '充足'),
  (1, '香醋', '调味', 'ml', 0.02, '充足'),
  (1, '可乐', '饮品', 'ml', 0.008, '充足')
ON CONFLICT (family_id, name) DO UPDATE
  SET category = EXCLUDED.category,
      unit     = EXCLUDED.unit,
      price    = EXCLUDED.price,
      stock    = EXCLUDED.stock;

INSERT INTO dishes (family_id, name, category, emoji, gradient, description, available, recipe, sold) VALUES
  (1, '红烧肉', '招牌热菜', '🍖', 'linear-gradient(140deg,#F9C98F,#E2542C)', '五花肉小火慢炖 90 分钟，冰糖收汁，肥而不腻、甜咸微稠。', true, '[{"name":"五花肉","qty":300},{"name":"冰糖","qty":20},{"name":"生抽","qty":15},{"name":"生姜","qty":10},{"name":"八角","qty":2},{"name":"料酒","qty":15}]'::jsonb, 128),
  (1, '糖醋排骨', '招牌热菜', '🍗', 'linear-gradient(140deg,#F5B27A,#C93F1E)', '排骨先炸后烧，酸甜口、亮汁收得紧。', true, '[{"name":"排骨","qty":400},{"name":"香醋","qty":25},{"name":"白糖","qty":30},{"name":"生姜","qty":10},{"name":"料酒","qty":15}]'::jsonb, 96),
  (1, '可乐鸡翅', '招牌热菜', '🍗', 'linear-gradient(140deg,#D8A277,#8C4A26)', '鸡翅中煎香后用可乐焖到浓稠，不用复杂调料也好吃。', true, '[{"name":"鸡翅中","qty":300},{"name":"可乐","qty":330},{"name":"生抽","qty":15},{"name":"生姜","qty":8}]'::jsonb, 74),
  (1, '番茄炒蛋', '家常小炒', '🍅', 'linear-gradient(140deg,#FFD08A,#EE6B3B)', '番茄出沙、蛋块嫩滑，一点糖提鲜，汤汁拌饭一绝。', true, '[{"name":"番茄","qty":250},{"name":"鸡蛋","qty":150},{"name":"食用油","qty":15},{"name":"白糖","qty":5},{"name":"盐","qty":3},{"name":"小葱","qty":5}]'::jsonb, 210),
  (1, '酸辣土豆丝', '家常小炒', '🥔', 'linear-gradient(140deg,#F7E2A8,#D9A93C)', '土豆丝手切更脆，白醋激香，干辣椒炝锅。', true, '[{"name":"土豆","qty":300},{"name":"干辣椒","qty":3},{"name":"香醋","qty":15},{"name":"食用油","qty":12},{"name":"盐","qty":3}]'::jsonb, 163),
  (1, '蒜蓉油麦菜', '家常小炒', '🥬', 'linear-gradient(140deg,#BFE3A0,#5E9E4A)', '大火快炒，蒜香浓，脆嫩不出水。', true, '[{"name":"油麦菜","qty":300},{"name":"大蒜","qty":15},{"name":"食用油","qty":12},{"name":"盐","qty":3}]'::jsonb, 141),
  (1, '紫菜蛋花汤', '汤羹', '🥣', 'linear-gradient(140deg,#CFE6E4,#4E8A86)', '一碗清口的汤，出锅前点几滴香油。', true, '[{"name":"紫菜","qty":5},{"name":"鸡蛋","qty":50},{"name":"香油","qty":3},{"name":"盐","qty":2},{"name":"小葱","qty":5}]'::jsonb, 88),
  (1, '白米饭', '主食', '🍚', 'linear-gradient(140deg,#F4F0E5,#CFC5B0)', '东北五常米，软硬适中。', true, '[{"name":"大米","qty":150}]'::jsonb, 420)
ON CONFLICT (family_id, name) DO NOTHING;

COMMIT;
