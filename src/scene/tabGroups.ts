/**
 * 景点栏分组（2026-12-04，用户："tab越来越多……有没有好办法来organize所有的tabs"；"再加一个西湖十景"；"再加上一个名园"）。
 * 第一行是分组，点开第二行是组里的景点。同一个景点可以在几组里出现，飞到同一个机位。
 * 加新景点：在 main.ts 的 landmarks 里加机位，再在这里对应的地理分组（和名园等主题组）里加一行。
 *
 * item：label 是按钮上写的字；go 是 landmarks 里的名字（省略就等于 label）；view 是不对应景点的单独机位（如双峰插云）。
 */
export interface TabItem { label: string; go?: string; view?: { position: [number, number, number]; target: [number, number, number] } }
export interface TabGroup { name: string; items: TabItem[]; noFly?: boolean } // noFly：组里景点很分散，点组只展开、镜头不动

export const TAB_GROUPS: TabGroup[] = [
  { name: '全景', items: [] },
  { name: '西湖十景', noFly: true, items: [ // 顺序用户定（12-04）
    { label: '苏堤春晓', go: '苏堤' },
    { label: '平湖秋月' },
    { label: '断桥残雪', go: '断桥' },
    { label: '柳浪闻莺' },
    { label: '三潭印月', go: '小瀛洲' }, // 十景的三潭印月看整座小瀛洲；湖中组的三潭印月看三座石塔
    { label: '花港观鱼' },
    { label: '雷峰夕照', view: { position: [-270, 6, 3222], target: [-247, 5, 3100] } }, // 用户给的角度（12-04）：南屏山脚往北看，近处南屏晚钟碑亭和石刻白墙、左下万工池，坡上雷峰塔；南山组的“雷峰塔”仍是湖上看
    { label: '曲院风荷' },
    { label: '南屏晚钟', go: '净慈寺' },
    // 双峰插云：12-05 用户："西湖十景里的双峰插云，也按照这个视角"——同"北高峰"按钮：峰顶西南往东北看残塔、华光庙和远处西湖
    // （原来是湖东边上空往西看北高峰、南高峰：position [500, 55, 1300]，target [-4000, 190, 2700]）
    { label: '双峰插云', view: { position: [-5283, 317, 1477], target: [-5193, 296, 1417] } },
  ] },
  // 12-04 用户：北山和孤山分开，孤山放在北山前面。白堤、锦带桥是上孤山的路，西泠桥连孤山西头，归孤山
  { name: '孤山', items: ['平湖秋月', '浙江图书馆', '孤山公园', '文澜阁', '放鹤亭', '冯小青墓', '西泠印社', '俞楼'].map((label) => ({ label })) }, // 12-04 用户：白堤、西泠桥、锦带桥不在孤山，挪到北山
  { name: '北山', items: ['断桥', '白堤', '锦带桥', '西泠桥', '保俶塔', '坚匏别墅', '抱青别墅', '孤云草舍', '抱朴道院', '岳王庙', '曲院风荷'].map((label) => ({ label })) },
  { name: '西岸', items: ['郭庄', '刘庄', '苏堤', '玉带桥', '花港观鱼', '蒋庄', '于谦墓'].map((label) => ({ label })) },
  { name: '湖中', items: ['小瀛洲', '三潭印月', '湖心亭'].map((label) => ({ label })) },
  { name: '南山', items: ['雷峰塔', '白云庵', '净慈寺', '龙井'].map((label) => ({ label })) }, // 12-05 龙井（风篁岭）归南山
  { name: '名园', noFly: true, items: [ // 12-04 用户：名园按钮去掉括号
    { label: '刘庄', go: '刘庄' },
    { label: '郭庄', go: '郭庄' },
    { label: '蒋庄', go: '蒋庄' },
    { label: '漪园', go: '白云庵' },
    { label: '坚匏别墅', go: '坚匏别墅' },
    { label: '抱青别墅', go: '抱青别墅' },
    { label: '孤云草舍', go: '孤云草舍' },
  ] },
  { name: '东岸·城', items: ['柳浪闻莺', '钱王祠', '杭州城'].map((label) => ({ label })) },
  { name: '湖外', noFly: true, items: ['灵隐寺', '下天竺', '中天竺', '上天竺', '三生石', '韬光寺', '北高峰', '六和塔', '钱塘江'] /* 12-05 用户排的顺序，去掉天竺香道 */.map((label) => ({ label })) },
];
