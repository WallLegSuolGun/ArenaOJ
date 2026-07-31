#!/bin/bash
# 实测一次代码运行的 CPU 峰值
# 1. 登录获取 JWT token
# 2. 后台采样 top 数据
# 3. 发送 /api/submissions/run 请求（Python 简单代码）
# 4. 停止采样，输出 CPU 峰值

cd /home/Arena/oj/api || exit 1

API="http://127.0.0.1:4000/api"

echo "=== Step 1: Login ==="
LOGIN=$(curl -s -X POST "$API/auth/login" -H "Content-Type: application/json" -d '{"username":"Archer","password":"admin123"}')
echo "$LOGIN" | head -c 200
echo ""
TOKEN=$(echo "$LOGIN" | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
if [ -z "$TOKEN" ]; then
  echo "LOGIN FAIL: $LOGIN"
  exit 1
fi
echo "Token: ${TOKEN:0:30}..."

echo ""
echo "=== Step 2: Start CPU sampler (background, 100ms interval) ==="
SAMPLE_FILE=/tmp/cpu-samples.txt
> $SAMPLE_FILE
( for i in $(seq 1 100); do
    top -bn1 | grep "%Cpu" | head -1 >> $SAMPLE_FILE
    sleep 0.1
  done ) &
SAMPLER_PID=$!
echo "Sampler PID=$SAMPLER_PID, sampling for ~10 seconds"

echo ""
echo "=== Step 3: Trigger /api/submissions/run (Python) ==="
# Python: 简单循环，约 100ms 运行时间
CODE='n=0
for i in range(1000000):
    n+=i
print(n)'
START=$(date +%s.%N)
RESP=$(curl -s -X POST "$API/submissions/run" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "$(python3 -c "import json; print(json.dumps({'language':'Python','code':'''$CODE''','stdin':'','timeLimitMs':2000,'memoryLimitMB':128}))")")
END=$(date +%s.%N)
echo "Response: $(echo $RESP | head -c 300)"
echo ""
echo "Run duration: $(echo "$END - $START" | bc)s"

# 等待采样完成
wait $SAMPLER_PID

echo ""
echo "=== Step 4: CPU samples analysis ==="
echo "Total samples: $(wc -l < $SAMPLE_FILE)"
echo ""
echo "All samples (us sy id):"
cat $SAMPLE_FILE
echo ""
echo "Peak us (user CPU):"
# 提取 us 字段，找最大值
awk '{ for(i=1;i<=NF;i++) if($i ~ /us,$/) { gsub(/us,/,"",$i); print $i } }' $SAMPLE_FILE | sort -rn | head -3
echo ""
echo "Peak us+sy:"
awk '{ us=0; sy=0; for(i=1;i<=NF;i++) { if($i ~ /us,/) { gsub(/us,/,"",$i); us=$i } if($i ~ /sy,/) { gsub(/sy,/,"",$i); sy=$i } } print us+sy }' $SAMPLE_FILE | sort -rn | head -3
