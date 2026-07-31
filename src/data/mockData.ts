import type {
  Problem,
  Contest,
  User,
  Submission,
  LeaderboardEntry,
  ContestStanding,
  Language,
  SubmissionStatus,
} from "@/types";

// ============ 常量数据 ============

export const TAGS = [
  "数组", "字符串", "动态规划", "贪心", "图论", "树", "数学",
  "二分查找", "排序", "哈希", "递归", "回溯", "位运算", "栈", "队列",
  "并查集", "线段树", "数论", "几何", "模拟", "DFS", "BFS", "前缀和", "双指针",
];

const USER_NAMES = [
  "void_lynx", "binary_fox", "quantum_ray", "neon_byte", "cipher_wren",
  "axiom_47", "drift_byte", "lumen_arc", "vertex_nyx", "echo_sky",
  "matrix_owl", "loop_zen", "pixel_ax", "core_bit", "syntax_wisp",
  "byte_hunter", "dataforge", "null_pointer", "stack_overflow", "heap_root",
  "queue_master", "graph_walker", "tree_sage", "recursion_god", "dp_master",
];

const TITLES = ["Grandmaster", "Master", "Candidate Master", "Expert", "Specialist", "Pupil", "Newbie"];

// ============ 题目数据 ============

function makeProblem(
  id: number,
  title: string,
  titleEn: string,
  difficulty: Problem["difficulty"],
  tags: string[],
  acceptance: number,
  totalSubmissions: number,
  description: string,
  inputFormat: string,
  outputFormat: string,
  samples: { input: string; output: string }[],
  testCases: { input: string; expected: string }[],
  hint?: string,
): Problem {
  const acSubmissions = Math.floor((acceptance / 100) * totalSubmissions);
  return {
    id, title, titleEn, difficulty, tags, description, inputFormat, outputFormat,
    samples, testCases, hint, acceptance, totalSubmissions, acSubmissions,
    timeLimit: 1000, memoryLimit: 256,
  };
}

export const PROBLEMS: Problem[] = [
  makeProblem(
    1000, "A+B Problem", "A Plus B Problem", "Easy", ["数学", "入门"], 98.5, 28543,
    "给定两个整数 A 和 B，请你计算 A + B 的值。",
    "一行，包含两个整数 A 和 B（-10^9 ≤ A, B ≤ 10^9）。",
    "一行，包含一个整数，表示 A + B 的值。",
    [
      { input: "1 2", output: "3" },
      { input: "10 20", output: "30" },
    ],
    [
      { input: "1 2", expected: "3" },
      { input: "-5 5", expected: "0" },
      { input: "1000000000 1000000000", expected: "2000000000" },
    ],
    "入门题，使用 cin/cout 或 scanf/printf 即可。",
  ),
  makeProblem(
    1001, "两数之和", "Two Sum", "Easy", ["数组", "哈希"], 56.8, 18923,
    "给定一个整数数组 nums 和一个目标值 target，请你在该数组中找出和为目标值的两个整数，并返回它们的下标。",
    "第一行：n 和 target（1 ≤ n ≤ 10^4，-10^9 ≤ target ≤ 10^9）\n第二行：n 个整数 nums[i]。",
    "一行，两个整数，表示两个下标（保证有唯一解）。",
    [
      { input: "3 9\n2 7 11 15", output: "0 1" },
      { input: "2 6\n3 3", output: "0 1" },
    ],
    [
      { input: "3 9\n2 7 11 15", expected: "0 1" },
      { input: "2 6\n3 3", expected: "0 1" },
    ],
    "考虑使用哈希表将时间复杂度降至 O(n)。",
  ),
  makeProblem(
    1002, "最长回文子串", "Longest Palindromic Substring", "Medium", ["字符串", "动态规划"], 41.2, 9821,
    "给定一个字符串 s，找到 s 中最长的回文子串。",
    "一行字符串 s（1 ≤ |s| ≤ 1000）。",
    "一个字符串，表示最长回文子串。",
    [{ input: "babad", output: "bab" }],
    [{ input: "babad", expected: "bab" }, { input: "cbbd", expected: "bb" }],
    "可使用中心扩展法 O(n²) 或 Manacher O(n)。",
  ),
  makeProblem(
    1003, "爬楼梯", "Climbing Stairs", "Easy", ["动态规划"], 67.3, 14258,
    "假设你正在爬楼梯。需要 n 阶你才能到达楼顶。每次你可以爬 1 或 2 个台阶。你有多少种不同的方法可以爬到楼顶呢？",
    "一个整数 n（1 ≤ n ≤ 45）。",
    "一个整数，表示方法数。",
    [{ input: "2", output: "2" }, { input: "3", output: "3" }],
    [{ input: "2", expected: "2" }, { input: "3", expected: "3" }, { input: "5", expected: "8" }],
    "f(n) = f(n-1) + f(n-2)。",
  ),
  makeProblem(
    1004, "最大子数组和", "Maximum Subarray", "Medium", ["数组", "动态规划", "前缀和"], 49.7, 11203,
    "给定一个整数数组 nums，找到一个具有最大和的连续子数组（至少一个元素），返回其最大和。",
    "第一行 n（1 ≤ n ≤ 10^5）\n第二行 n 个整数 nums[i]（-10^4 ≤ nums[i] ≤ 10^4）。",
    "一个整数，表示最大子数组和。",
    [{ input: "9\n-2 1 -3 4 -1 2 1 -5 4", output: "6" }],
    [{ input: "9\n-2 1 -3 4 -1 2 1 -5 4", expected: "6" }, { input: "1\n1", expected: "1" }],
    "Kadane 算法。",
  ),
  makeProblem(
    1005, "合并两个有序数组", "Merge Sorted Arrays", "Easy", ["数组", "双指针", "排序"], 72.1, 8541,
    "给定两个按非递减顺序排列的整数数组 nums1 和 nums2，合并 nums2 到 nums1 中。",
    "第一行 m n\n第二行 nums1\n第三行 nums2",
    "合并后的 nums1（一行输出）",
    [{ input: "3 3\n1 2 3 0 0 0\n2 5 6", output: "1 2 2 3 5 6" }],
    [{ input: "3 3\n1 2 3 0 0 0\n2 5 6", expected: "1 2 2 3 5 6" }],
    "双指针从后往前填充。",
  ),
  makeProblem(
    1006, "二叉树的中序遍历", "Binary Tree Inorder Traversal", "Easy", ["树", "DFS", "递归"], 78.4, 6321,
    "给定一个二叉树的根节点 root，返回它的中序遍历。",
    "一行按层序遍历的节点值，null 表示空节点。",
    "一行中序遍历的节点值。",
    [{ input: "1 null 2 3", output: "1 3 2" }],
    [{ input: "1 null 2 3", expected: "1 3 2" }],
    "递归或迭代（栈模拟）。",
  ),
  makeProblem(
    1007, "有效的括号", "Valid Parentheses", "Easy", ["栈", "字符串"], 60.5, 12044,
    "给定一个只包括 '('，')'，'{'，'}'，'['，']' 的字符串 s，判断字符串是否有效。",
    "一个字符串 s（1 ≤ |s| ≤ 10^4）。",
    "true 或 false。",
    [{ input: "()", output: "true" }, { input: "(]", output: "false" }],
    [{ input: "()", expected: "true" }, { input: "(]", expected: "false" }, { input: "{[]}", expected: "true" }],
    "栈。",
  ),
  makeProblem(
    1008, "最长递增子序列", "Longest Increasing Subsequence", "Medium", ["数组", "动态规划", "二分查找"], 51.3, 7842,
    "给定一个整数数组 nums，找到其中最长严格递增子序列的长度。",
    "第一行 n\n第二行 n 个整数。",
    "一个整数。",
    [{ input: "8\n10 9 2 5 3 7 101 18", output: "4" }],
    [{ input: "8\n10 9 2 5 3 7 101 18", expected: "4" }, { input: "1\n0", expected: "1" }],
    "O(n log n) 二分。",
  ),
  makeProblem(
    1009, "编辑距离", "Edit Distance", "Hard", ["字符串", "动态规划"], 38.9, 4231,
    "给定两个单词 word1 和 word2，返回将 word1 转换成 word2 所使用的最少操作数（插入、删除、替换）。",
    "两行，每行一个字符串。",
    "一个整数。",
    [{ input: "horse\nros", output: "3" }],
    [{ input: "horse\nros", expected: "3" }, { input: "intention\nexecution", expected: "5" }],
    "经典 DP。",
  ),
  makeProblem(
    1010, "翻转二叉树", "Invert Binary Tree", "Easy", ["树", "DFS"], 80.2, 5421,
    "给定一棵二叉树的根节点 root，翻转这棵二叉树，并返回其根节点。",
    "一行按层序遍历的节点值，null 表示空节点。",
    "一行翻转后的层序遍历。",
    [{ input: "4 2 7 1 3 6 9", output: "4 7 2 9 6 3 1" }],
    [{ input: "4 2 7 1 3 6 9", expected: "4 7 2 9 6 3 1" }],
    "递归交换左右子树。",
  ),
  makeProblem(
    1011, "合并 K 个升序链表", "Merge K Sorted Lists", "Hard", ["堆", "链表", "分治"], 35.4, 3128,
    "给你一个链表数组，每个链表都已经按升序排列。请你将所有链表合并到一个升序链表中。",
    "第一行 k\n接下来 k 行，每行一个链表（用空格分隔）",
    "一行合并后的链表。",
    [{ input: "3\n1 4 5\n1 3 4\n2 6", output: "1 1 2 3 4 4 5 6" }],
    [{ input: "3\n1 4 5\n1 3 4\n2 6", expected: "1 1 2 3 4 4 5 6" }],
    "优先队列。",
  ),
  makeProblem(
    1012, "搜索二维矩阵", "Search 2D Matrix", "Medium", ["数组", "二分查找"], 47.8, 6851,
    "编写一个高效的算法来判断 m x n 矩阵中是否存在一个目标值。",
    "第一行 m n target\n接下来 m 行矩阵",
    "true 或 false。",
    [{ input: "3 4 3\n1 3 5 7\n10 11 16 20\n23 30 34 60", output: "true" }],
    [{ input: "3 4 3\n1 3 5 7\n10 11 16 20\n23 30 34 60", expected: "true" }],
    "二分。",
  ),
  makeProblem(
    1013, "不同路径", "Unique Paths", "Medium", ["数学", "动态规划", "组合"], 65.1, 5821,
    "一个机器人位于 m x n 网格的左上角，每次只能向下或向右移动一步，问到达右下角有多少条不同路径。",
    "一行 m n",
    "一个整数。",
    [{ input: "3 7", output: "28" }],
    [{ input: "3 7", expected: "28" }, { input: "3 2", expected: "3" }],
    "组合数 C(m+n-2, m-1)。",
  ),
  makeProblem(
    1014, "岛屿数量", "Number of Islands", "Medium", ["图论", "DFS", "BFS", "并查集"], 55.6, 9124,
    "给你一个由 '1'（陆地）和 '0'（水）组成的二维网格，请你计算网格中岛屿的数量。",
    "第一行 m n\n接下来 m 行，每行 n 个字符",
    "一个整数。",
    [{ input: "4 5\n11110\n11010\n11000\n00000", output: "1" }],
    [{ input: "4 5\n11110\n11010\n11000\n00000", expected: "1" }],
    "DFS 染色。",
  ),
  makeProblem(
    1015, "前 K 个高频元素", "Top K Frequent Elements", "Medium", ["堆", "哈希", "排序"], 62.3, 4721,
    "给你一个整数数组 nums 和一个整数 k，请你返回其中出现频率前 k 高的元素。",
    "第一行 n k\n第二行 n 个整数",
    "一行 k 个整数。",
    [{ input: "6 2\n1 1 1 2 2 3", output: "1 2" }],
    [{ input: "6 2\n1 1 1 2 2 3", expected: "1 2" }],
    "哈希 + 优先队列。",
  ),
  makeProblem(
    1016, "二叉树的最大深度", "Max Depth of Binary Tree", "Easy", ["树", "DFS"], 82.1, 6782,
    "给定一个二叉树，找出其最大深度。",
    "一行层序遍历",
    "一个整数。",
    [{ input: "3 9 20 null null 15 7", output: "3" }],
    [{ input: "3 9 20 null null 15 7", expected: "3" }],
    "递归。",
  ),
  makeProblem(
    1017, "颜色分类", "Sort Colors", "Medium", ["数组", "排序", "双指针"], 58.7, 5210,
    "给定一个包含红色、白色和蓝色共 n 个元素的数组，原地对它们进行排序，使得相同颜色相邻。",
    "一行 n 个整数（0/1/2）",
    "一行排序后的数组",
    [{ input: "2 0 2 1 1 0", output: "0 0 1 1 2 2" }],
    [{ input: "2 0 2 1 1 0", expected: "0 0 1 1 2 2" }],
    "三指针（荷兰国旗问题）。",
  ),
  makeProblem(
    1018, "买卖股票的最佳时机", "Best Time to Buy and Sell Stock", "Easy", ["数组", "动态规划", "贪心"], 70.5, 13421,
    "给定一个数组 prices，它的第 i 个元素 prices[i] 表示一支给定股票第 i 天的价格。你只能选择某一天买入并选择未来某一个不同的日子卖出，计算你所能获取的最大利润。",
    "第一行 n\n第二行 n 个整数",
    "一个整数。",
    [{ input: "6\n7 1 5 3 6 4", output: "5" }],
    [{ input: "6\n7 1 5 3 6 4", expected: "5" }, { input: "5\n7 6 4 3 1", expected: "0" }],
    "维护前缀最小值。",
  ),
  makeProblem(
    1019, "单词接龙", "Word Ladder", "Hard", ["图论", "BFS"], 32.4, 2891,
    "字典 wordList 中从单词 beginWord 到 endWord 的最短转换序列长度。",
    "第一行 beginWord endWord\n第二行 wordList（空格分隔）",
    "一个整数。",
    [{ input: "hit cog\nhot dot dog lot log cog", output: "5" }],
    [{ input: "hit cog\nhot dot dog lot log cog", expected: "5" }],
    "BFS。",
  ),
  makeProblem(
    1020, "数组中的第 K 个最大元素", "Kth Largest Element", "Medium", ["数组", "堆", "分治"], 53.8, 8412,
    "给定整数数组 nums 和整数 k，请返回数组中第 k 个最大的元素。",
    "第一行 n k\n第二行 n 个整数",
    "一个整数。",
    [{ input: "6 2\n3 2 1 5 6 4", output: "5" }],
    [{ input: "6 2\n3 2 1 5 6 4", expected: "5" }],
    "快速选择 / 优先队列。",
  ),
  makeProblem(
    1021, "合并区间", "Merge Intervals", "Medium", ["数组", "排序"], 56.4, 7654,
    "给出一个区间的集合，请合并所有重叠的区间。",
    "第一行 n\n接下来 n 行，每行两个整数",
    "合并后的区间。",
    [{ input: "4\n1 3\n2 6\n8 10\n15 18", output: "1 6\n8 10\n15 18" }],
    [{ input: "4\n1 3\n2 6\n8 10\n15 18", expected: "1 6\n8 10\n15 18" }],
    "排序后扫描。",
  ),
  makeProblem(
    1022, "全排列", "Permutations", "Medium", ["回溯", "递归"], 71.2, 6421,
    "给定一个不含重复数字的数组 nums，返回其所有可能的全排列。",
    "一行 n 个整数",
    "若干行，每行一个排列",
    [{ input: "1 2 3", output: "1 2 3\n1 3 2\n2 1 3\n2 3 1\n3 1 2\n3 2 1" }],
    [{ input: "1 2 3", expected: "1 2 3\n1 3 2\n2 1 3\n2 3 1\n3 1 2\n3 2 1" }],
    "回溯。",
  ),
  makeProblem(
    1023, "课程表", "Course Schedule", "Medium", ["图论", "BFS", "拓扑排序"], 48.9, 6231,
    "你必须选修 numCourses 门课程，记为 0 到 numCourses-1。给你数组 prerequisites，其中 prerequisites[i] = [a, b] 表示如果要选 a 必须先选 b。判断是否可能完成所有课程。",
    "第一行 numCourses n\n接下来 n 行 prerequisites",
    "true 或 false",
    [{ input: "2 1\n1 0", output: "true" }],
    [{ input: "2 1\n1 0", expected: "true" }, { input: "2 2\n1 0\n0 1", expected: "false" }],
    "拓扑排序。",
  ),
  makeProblem(
    1024, "实现 Trie 树", "Implement Trie", "Medium", ["树", "字符串", "设计"], 62.7, 3582,
    "Trie 树的前缀树，实现 insert, search, startsWith 方法。",
    "一系列操作",
    "对应输出",
    [{ input: "insert apple\nsearch apple", output: "true" }],
    [{ input: "insert apple\nsearch apple", expected: "true" }],
    "字典树。",
  ),
  makeProblem(
    1025, "滑动窗口最大值", "Sliding Window Maximum", "Hard", ["数组", "队列", "单调队列"], 36.8, 3421,
    "给你一个整数数组 nums 和一个滑动窗口的大小 k，返回每个滑动窗口中的最大值。",
    "第一行 n k\n第二行 n 个整数",
    "一行输出",
    [{ input: "8 3\n1 3 -1 -3 5 3 6 7", output: "3 3 5 5 6 7" }],
    [{ input: "8 3\n1 3 -1 -3 5 3 6 7", expected: "3 3 5 5 6 7" }],
    "单调队列。",
  ),
  makeProblem(
    1026, "最小覆盖子串", "Minimum Window Substring", "Hard", ["字符串", "滑动窗口", "哈希"], 31.2, 2581,
    "给你一个字符串 s 和一个字符串 t，返回 s 中涵盖 t 所有字符的最小子串。",
    "两行：s 和 t",
    "一个子串",
    [{ input: "ADOBECODEBANC\nABC", output: "BANC" }],
    [{ input: "ADOBECODEBANC\nABC", expected: "BANC" }],
    "滑动窗口。",
  ),
  makeProblem(
    1027, "环形链表 II", "Linked List Cycle II", "Medium", ["链表", "双指针"], 49.5, 4721,
    "给定一个链表的头节点 head，返回链表开始入环的第一个节点。",
    "一行链表节点值，pos 表示入环位置",
    "一个整数（入环节点的索引）或 -1",
    [{ input: "3 2 0 -4 1", output: "1" }],
    [{ input: "3 2 0 -4 1", expected: "1" }],
    "快慢指针。",
  ),
  makeProblem(
    1028, "最长公共前缀", "Longest Common Prefix", "Easy", ["字符串"], 73.8, 7892,
    "编写一个函数来查找字符串数组中的最长公共前缀。",
    "第一行 n\n接下来 n 行字符串",
    "一个字符串",
    [{ input: "3\nflower\nflow\nflight", output: "fl" }],
    [{ input: "3\nflower\nflow\nflight", expected: "fl" }],
    "纵向扫描。",
  ),
  makeProblem(
    1029, "字符串相乘", "Multiply Strings", "Medium", ["字符串", "数学", "模拟"], 41.3, 4123,
    "给定两个以字符串形式表示的非负整数 num1 和 num2，返回它们的乘积。",
    "两行字符串",
    "一行字符串",
    [{ input: "123\n456", output: "56088" }],
    [{ input: "123\n456", expected: "56088" }],
    "高精度乘法。",
  ),
  makeProblem(
    1030, "矩阵快速幂斐波那契", "Fibonacci with Matrix Power", "Hard", ["数学", "矩阵", "递归"], 28.6, 1843,
    "给定 n，求斐波那契数列第 n 项对 10^9 + 7 取模的值（0 ≤ n ≤ 10^18）。",
    "一个整数 n",
    "一个整数",
    [{ input: "10", output: "55" }],
    [{ input: "10", expected: "55" }, { input: "1000000000000000000", expected: "209789454" }],
    "矩阵快速幂 O(log n)。",
  ),
  makeProblem(
    1031, "树状数组单点修改", "BIT Point Update Range Query", "Hard", ["树状数组", "数组", "前缀和"], 33.5, 2103,
    "给定数组 a，支持两种操作：1. 单点修改 2. 区间求和。强制在线。",
    "第一行 n q\n第二行 a[i]\n接下来 q 行操作",
    "对于每次查询输出结果",
    [{ input: "5 3\n1 2 3 4 5\n2 1 3\n1 2 6\n2 1 3", output: "6\n10" }],
    [{ input: "5 3\n1 2 3 4 5\n2 1 3\n1 2 6\n2 1 3", expected: "6\n10" }],
    "BIT (Fenwick Tree)。",
  ),
  makeProblem(
    1032, "线段树区间更新", "Segment Tree Range Update", "Hard", ["线段树", "数组", "lazy 标记"], 27.9, 1622,
    "给定数组 a，支持：1. 区间 [l,r] 加 v 2. 区间求和。强制在线。",
    "第一行 n q\n第二行 a[i]\n接下来 q 行操作",
    "每次查询输出",
    [{ input: "4 4\n1 2 3 4\n2 1 3\n1 1 3 5\n2 1 3", output: "6\n21" }],
    [{ input: "4 4\n1 2 3 4\n2 1 3\n1 1 3 5\n2 1 3", expected: "6\n21" }],
    "线段树 + lazy propagation。",
  ),
];

// ============ 用户数据 ============

function makeHeatmap(yearsBack = 1): { date: string; count: number }[] {
  const cells: { date: string; count: number }[] = [];
  const now = new Date();
  const start = new Date(now);
  start.setDate(now.getDate() - 364);
  for (let i = 0; i < 365; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const dayOfWeek = d.getDay();
    const r = Math.random();
    let count = 0;
    if (r < 0.4) count = 0;
    else if (r < 0.6) count = Math.floor(Math.random() * 3) + 1;
    else if (r < 0.85) count = Math.floor(Math.random() * 6) + 3;
    else count = Math.floor(Math.random() * 10) + 8;
    // 周末活跃度略低
    if (dayOfWeek === 0 || dayOfWeek === 6) count = Math.floor(count * 0.7);
    cells.push({ date, count });
  }
  return cells;
}

const RATING_TEMPLATES = [
  { base: 2850, trend: [3200, 3150, 3280, 3050, 2900, 2850], title: "Grandmaster" },
  { base: 2620, trend: [2480, 2520, 2580, 2460, 2620, 2700], title: "Master" },
  { base: 2380, trend: [2200, 2280, 2310, 2380, 2400, 2380], title: "Candidate Master" },
  { base: 2105, trend: [1950, 2010, 2080, 2105, 2150, 2105], title: "Expert" },
  { base: 1820, trend: [1750, 1780, 1820, 1800, 1820, 1850], title: "Specialist" },
  { base: 1540, trend: [1380, 1450, 1500, 1540, 1520, 1540], title: "Pupil" },
  { base: 1280, trend: [1100, 1180, 1250, 1280, 1300, 1280], title: "Newbie" },
];

function makeRatingHistory(base: number, count: number): { contestId: number; contestName: string; rating: number; date: number; rank: number }[] {
  const out: { contestId: number; contestName: string; rating: number; date: number; rank: number }[] = [];
  const now = Date.now();
  const contestNames = ["Weekly Round #42", "Spring Challenge 2026", "Algorithm Cup", "Rated Battle #88", "Div2 #156", "Training Contest", "Beginner Cup"];
  for (let i = 0; i < count; i++) {
    const delta = Math.floor((Math.random() - 0.4) * 80);
    const rating = Math.max(800, base + delta + i * 5 - count * 2);
    out.push({
      contestId: 100 + i,
      contestName: contestNames[i % contestNames.length],
      rating,
      date: now - (count - i) * 7 * 86400000,
      rank: Math.floor(50 + Math.random() * 400),
    });
  }
  return out;
}

const ACHIEVEMENTS_POOL = [
  { id: "first_ac", name: "首次 AC", description: "提交并通过第一道题目", icon: "Trophy", color: "lime" as const },
  { id: "streak_7", name: "连续 7 天", description: "连续 7 天提交至少一题", icon: "Flame", color: "flame" as const },
  { id: "streak_30", name: "连续 30 天", description: "连续 30 天提交至少一题", icon: "Zap", color: "magenta" as const },
  { id: "hundred_ac", name: "百题斩", description: "通过 100 道题目", icon: "Award", color: "lime" as const },
  { id: "div_master", name: "DP 大师", description: "通过 30 道动态规划题", icon: "Brain", color: "aqua" as const },
  { id: "graph_walker", name: "图论行者", description: "通过 20 道图论题", icon: "Network", color: "aqua" as const },
  { id: "speed_runner", name: "极速选手", description: "在 5 分钟内 AC 一道题", icon: "Gauge", color: "flame" as const },
  { id: "first_blood", name: "一血收割者", description: "在比赛中获得一血", icon: "Swords", color: "magenta" as const },
  { id: "rated_master", name: "上分达人", description: "Rating 突破 2400", icon: "Crown", color: "lime" as const },
  { id: "perfect_contest", name: "AK 比赛", description: "在 Rated 比赛中完成所有题目", icon: "Star", color: "magenta" as const },
];

function makeUser(idx: number): User {
  const username = USER_NAMES[idx % USER_NAMES.length];
  const template = RATING_TEMPLATES[idx % RATING_TEMPLATES.length];
  const rating = template.base + Math.floor((Math.random() - 0.5) * 50);
  const maxRating = rating + Math.floor(Math.random() * 100);
  const solvedCount = Math.floor(50 + Math.random() * 500);
  const submissionCount = Math.floor(solvedCount * (1.5 + Math.random() * 1.5));
  const acRate = Math.floor((solvedCount / submissionCount) * 100);

  const tagStats: Record<string, number> = {};
  TAGS.slice(0, 10).forEach((tag) => {
    tagStats[tag] = Math.floor(Math.random() * 30) + 1;
  });

  const ratingHistory = makeRatingHistory(rating, 6 + Math.floor(Math.random() * 6));

  const achievements = ACHIEVEMENTS_POOL.slice(0, 3 + Math.floor(Math.random() * 5)).map((a, i) => ({
    ...a,
    unlockedAt: Date.now() - (i + 1) * 7 * 86400000,
  }));

  return {
    id: `user_${idx}`,
    username,
    avatar: username.slice(0, 2).toUpperCase(),
    bio: pick([
      "一个被算法虐了千百遍的少年。",
      "AC 一时爽，一直 AC 一直爽。",
      "Debug 是程序员生活的全部。",
      "擅长 DP，但只会递推。",
      "Code is poetry, also pain.",
      "立志成为 GM。",
      "刷题使我快乐。",
      "memory limit exceeded 是日常。",
    ]),
    rating,
    maxRating,
    rank: 0,
    solvedCount,
    submissionCount,
    acRate,
    tagStats,
    ratingHistory,
    submissionHeatmap: makeHeatmap(),
    achievements,
    joinedAt: Date.now() - (100 + Math.floor(Math.random() * 800)) * 86400000,
    title: template.title,
  };
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export const USERS: User[] = Array.from({ length: 24 }, (_, i) => makeUser(i)).sort((a, b) => b.rating - a.rating);
USERS.forEach((u, i) => (u.rank = i + 1));

// 当前登录用户（默认第一个）
export const CURRENT_USER: User = (() => {
  const base = makeUser(0);
  base.id = "user_me";
  base.username = "neo_coder";
  base.avatar = "NC";
  base.bio = "在赛博空间写代码的行者 // 永远调试中";
  base.rating = 1842;
  base.maxRating = 1923;
  base.title = "Expert";
  base.solvedCount = 168;
  base.submissionCount = 412;
  base.acRate = 40;
  base.joinedAt = Date.now() - 423 * 86400000;
  return base;
})();
CURRENT_USER.rank = USERS.filter((u) => u.rating > CURRENT_USER.rating).length + 1;

// ============ 比赛数据 ============

const now = Date.now();
const HOUR = 3600000;
const DAY = 86400000;

export const CONTESTS: Contest[] = [
  {
    id: 1, title: "Weekly Round #156", description: "每周一次的算法训练赛，4 道题，2 小时，前 30% 加分。",
    startTime: now - 30 * 60000, endTime: now + 90 * 60000, status: "ongoing",
    problemIds: [1001, 1003, 1008, 1014], participants: 842,
    organizer: "CodeArena Official", type: "Rated", accentColor: "lime",
  },
  {
    id: 2, title: "Algorithm Cup 2026", description: "年度算法杯，6 道题，3 小时，冠军获得 GM 称号。",
    startTime: now + 2 * DAY, endTime: now + 2 * DAY + 3 * HOUR, status: "upcoming",
    problemIds: [1009, 1011, 1019, 1025, 1026, 1030], participants: 2104,
    organizer: "ICPC China", type: "Rated", accentColor: "magenta",
  },
  {
    id: 3, title: "Beginner Cup #22", description: "面向新手友好，3 道简单题，1 小时。无 Rating 变化。",
    startTime: now + 6 * HOUR, endTime: now + 7 * HOUR, status: "upcoming",
    problemIds: [1000, 1003, 1018], participants: 312,
    organizer: "CodeArena Official", type: "Practice", accentColor: "aqua",
  },
  {
    id: 4, title: "Div2 #88", description: "Div2 比赛，5 道题，2 小时，1200-2100 可加分。",
    startTime: now + 1 * DAY + 4 * HOUR, endTime: now + 1 * DAY + 6 * HOUR, status: "upcoming",
    problemIds: [1002, 1004, 1008, 1014, 1020], participants: 1247,
    organizer: "CodeArena Official", type: "Rated", accentColor: "flame",
  },
  {
    id: 5, title: "Graph Theory Special", description: "图论专场，5 道图论题。",
    startTime: now - 7 * DAY, endTime: now - 7 * DAY + 3 * HOUR, status: "ended",
    problemIds: [1014, 1019, 1023, 1027, 1025], participants: 689,
    organizer: "Graph Master", type: "Rated", accentColor: "aqua",
  },
  {
    id: 6, title: "DP Training #12", description: "动态规划训练赛，5 道 DP 题。",
    startTime: now - 14 * DAY, endTime: now - 14 * DAY + 2 * HOUR, status: "ended",
    problemIds: [1003, 1004, 1008, 1009, 1018], participants: 542,
    organizer: "DP Master", type: "Unrated", accentColor: "lime",
  },
  {
    id: 7, title: "Spring Challenge 2026", description: "春季挑战赛，7 道题，4 小时。",
    startTime: now + 5 * DAY, endTime: now + 5 * DAY + 4 * HOUR, status: "upcoming",
    problemIds: [1000, 1001, 1002, 1003, 1004, 1005, 1018], participants: 0,
    organizer: "CodeArena Official", type: "Rated", accentColor: "flame",
  },
  {
    id: 8, title: "Hackathon #3", description: "黑客马拉松，8 小时开放式解题。",
    startTime: now + 10 * DAY, endTime: now + 10 * DAY + 8 * HOUR, status: "upcoming",
    problemIds: [1011, 1019, 1025, 1026, 1030, 1031, 1032, 1009], participants: 0,
    organizer: "Hack Club", type: "Unrated", accentColor: "magenta",
  },
];

// ============ 比赛排行榜 ============

export function makeContestStandings(contestId: number, problemCount: number): ContestStanding[] {
  const colors = ["lime", "magenta", "flame", "aqua", "lime", "magenta", "flame", "aqua"];
  return USERS.slice(0, 20).map((u, i) => {
    const solved = Math.max(0, problemCount - Math.floor(i / 4));
    const problems = Array.from({ length: problemCount }, (_, pIdx) => {
      const isSolved = pIdx < solved;
      const isFirstBlood = isSolved && i === 0 && pIdx === solved - 1;
      return {
        problemId: pIdx,
        status: isSolved ? "AC" as const : Math.random() > 0.6 ? "WA" as const : "Untouched" as const,
        attempts: isSolved ? Math.floor(Math.random() * 3) + 1 : Math.floor(Math.random() * 3),
        acTime: isSolved ? Math.floor(Math.random() * 120) + pIdx * 15 : undefined,
        isFirstBlood,
      };
    });
    const penalty = problems.reduce((sum, p) => sum + (p.acTime || 0) * 60 + (p.attempts - 1) * 1200, 0);
    return {
      rank: i + 1,
      username: u.username,
      avatar: u.avatar,
      rating: u.rating,
      solved,
      penalty,
      problems,
    };
  });
}

// ============ 提交记录生成 ============

const LANGS: Language[] = ["C++", "Python", "Java", "JavaScript"];
const STATUS_WEIGHTS: { status: SubmissionStatus; weight: number }[] = [
  { status: "AC", weight: 35 },
  { status: "WA", weight: 30 },
  { status: "TLE", weight: 12 },
  { status: "RE", weight: 8 },
  { status: "MLE", weight: 4 },
  { status: "CE", weight: 6 },
  { status: "Pending", weight: 5 },
];

function pickStatus(): SubmissionStatus {
  const total = STATUS_WEIGHTS.reduce((s, x) => s + x.weight, 0);
  let r = Math.random() * total;
  for (const s of STATUS_WEIGHTS) {
    r -= s.weight;
    if (r <= 0) return s.status;
  }
  return "AC";
}

export const SUBMISSIONS: Submission[] = (() => {
  const out: Submission[] = [];
  for (let i = 0; i < 120; i++) {
    const user = USERS[Math.floor(Math.random() * USERS.length)];
    const problem = PROBLEMS[Math.floor(Math.random() * PROBLEMS.length)];
    const status = pickStatus();
    const totalCases = problem.testCases.length;
    const passedCases = status === "AC" ? totalCases : Math.floor(Math.random() * totalCases);
    out.push({
      id: `sub_${10000 + i}`,
      problemId: problem.id,
      userId: user.id,
      username: user.username,
      language: LANGS[Math.floor(Math.random() * LANGS.length)],
      code: "",
      status,
      time: Math.floor(Math.random() * 800) + 10,
      memory: Math.floor(Math.random() * 50000) + 1024,
      createdAt: Date.now() - Math.floor(Math.random() * 86400000 * 30),
      passedCases,
      totalCases,
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
})();

// ============ 全球排行榜 ============

export const LEADERBOARD: LeaderboardEntry[] = USERS.map((u, i) => ({
  rank: i + 1,
  username: u.username,
  avatar: u.avatar,
  rating: u.rating,
  maxRating: u.maxRating,
  solved: u.solvedCount,
  acRate: u.acRate,
  trend: Math.random() > 0.6 ? "up" : Math.random() > 0.6 ? "down" : "same",
  trendValue: Math.floor(Math.random() * 50),
  title: u.title,
}));

// ============ 工具函数 ============

export function getProblem(id: number): Problem | undefined {
  return PROBLEMS.find((p) => p.id === id);
}

export function getContest(id: number): Contest | undefined {
  return CONTESTS.find((c) => c.id === id);
}

export function getUser(username: string): User | undefined {
  if (username === CURRENT_USER.username) return CURRENT_USER;
  return USERS.find((u) => u.username === username);
}

export function getSubmissionsByProblem(problemId: number): Submission[] {
  return SUBMISSIONS.filter((s) => s.problemId === problemId);
}

export function getSubmissionsByUser(username: string): Submission[] {
  return SUBMISSIONS.filter((s) => s.username === username);
}

export function getRandomProblems(count: number): Problem[] {
  const shuffled = [...PROBLEMS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export function getDailyProblem(): Problem {
  // 基于"今天"的稳定种子
  const day = Math.floor(Date.now() / 86400000);
  return PROBLEMS[day % PROBLEMS.length];
}

export function getUpcomingContests(): Contest[] {
  return CONTESTS.filter((c) => c.status === "upcoming").sort((a, b) => a.startTime - b.startTime);
}

export function getOngoingContests(): Contest[] {
  return CONTESTS.filter((c) => c.status === "ongoing");
}

export function getEndedContests(): Contest[] {
  return CONTESTS.filter((c) => c.status === "ended").sort((a, b) => b.endTime - a.endTime);
}
