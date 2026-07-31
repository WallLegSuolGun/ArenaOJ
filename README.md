# Arena OJ

## **无偿**技术支持：QQ17772177

# 关于默认管理员账户：
运行```npm run setup-admin ```,用户Archer 默认密码admin123

<img width="1590" height="768" alt="image" src="https://github.com/user-attachments/assets/0e035f53-e42d-4b75-b283-63aa4fbbf982" />

<img width="1594" height="776" alt="image" src="https://github.com/user-attachments/assets/79f2c2fa-1d42-4830-ae02-e52de1763207" />

<img width="1586" height="760" alt="image" src="https://github.com/user-attachments/assets/b2d05e4f-3674-49fe-a466-02e9dbb27931" />

<img width="1588" height="761" alt="image" src="https://github.com/user-attachments/assets/53be961b-46be-4b00-b720-aaee2a7f71ce" />


一个现代化、全功能的在线判题系统（Online Judge），支持多语言代码评测、比赛管理、团队协作与防作弊检测。

## 核心特性

### 多引擎判题
- **Docker 容器隔离** — 默认引擎，通过 Warm Pool 预热容器实现毫秒级判题
- **本地沙箱** — 无需 Docker，降权运行 + VmRSS 内存监控，启动更快
- **WASM 运行时** — WebAssembly 沙箱，默认禁用系统调用，安全性最高
- 支持 C++ / Python / Java / JavaScript 四种语言
- 可选 `-O2` 优化、SPJ 自定义校验器、测试点级别详情（耗时/内存/状态）

### 比赛系统
- 四种评分模式：ICPC（罚时）、OI（最高分）、IOI（最近提交）、CF（积分衰减）
- 实时排名、封榜、虚拟参与、First Blood
- Rating 结算（Elo 算法，可配置 K 因子与奖惩上限）
- 团队私有比赛

### 团队协作
- 创建团队（公开/私有/隐藏三种可见性）
- 团队题目管理、团队题单（支持题目排序与可见性控制）
- 细粒度成员权限（owner / admin / member）
- 团队转让、成员邀请与审批

### 防作弊检测
- 比赛期间失焦事件记录（切屏、离开页面）
- 代码相似度检测（Moss 算法）
- IP 与设备指纹异常检测
- AI 生成代码识别（DeepSeek API）

### 社区与成长
- 题解系统（审核机制：待审核 / 通过 / 拒绝）
- 题目讨论区（支持回复、点赞、剧透标记）
- 每日打卡、连续签到、成就系统
- 用户 Rating 历史、提交热力图、能力雷达图

### 管理后台
- 题目 CRUD、批量测试数据上传（zip，支持多种命名格式）
- 比赛管理、用户管理（封禁、角色分配）
- 站点配置（站点名称、注册开关、维护模式、判题引擎切换）
- 公告系统（全站 / 定向推送）

## 技术栈

**前端：** React 18 + TypeScript + Vite + Tailwind CSS + Framer Motion  
**后端：** Node.js + Express 4 + TypeScript + MySQL 8  
**判题：** Docker Engine API / 本地沙箱（rlimit + 降权）/ wasmtime  
**部署：** systemd + nginx，支持一键迁移脚本

## 快速开始

```bash
curl -fsSL https://arena-desploy.oss-cn-beijing.aliyuncs.com/quickstart.sh | sudo bash
```
