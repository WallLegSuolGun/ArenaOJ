#!/bin/bash
# C++ 实测：编译+运行 CPU 占用
cd /home/Arena/oj/api || exit 1
API="http://127.0.0.1:4000/api"

echo "=== Login ==="
TOKEN=$(curl -s -X POST "$API/auth/login" -H "Content-Type: application/json" -d '{"username":"Archer","password":"admin123"}' | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))")
[ -z "$TOKEN" ] && { echo "LOGIN FAIL"; exit 1; }
echo "OK"

echo ""
echo "=== CPU baseline (idle) ==="
top -bn1 | grep "%Cpu"

echo ""
echo "=== Sampling during C++ compile+run (10s window) ==="
SAMPLE_FILE=/tmp/cpu-cpp-samples.txt
> $SAMPLE_FILE
( for i in $(seq 1 100); do
    top -bn1 | grep "%Cpu" >> $SAMPLE_FILE
    sleep 0.1
  done ) &
SAMPLER_PID=$!

# C++: 简单累加（编译会消耗 CPU）
sleep 1  # 先采样 1s 空闲
echo "  Triggering C++ run..."
RESP=$(curl -s -X POST "$API/submissions/run" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"language":"C++","code":"#include <iostream>\nint main(){long long n=0; for(int i=0;i<1000000;i++) n+=i; std::cout<<n; return 0;}","stdin":"","timeLimitMs":2000,"memoryLimitMB":128}')
echo "  Response: $RESP"

wait $SAMPLER_PID

echo ""
echo "=== Peak CPU samples (top 5 us+sy) ==="
awk '{
  us=0; sy=0;
  for(i=1;i<=NF;i++) {
    if($i ~ /^us,/) { gsub(/us,/,"",$i); us=$i+0 }
    if($i ~ /^sy,/) { gsub(/sy,/,"",$i); sy=$i+0 }
  }
  # 也处理 "10.0 us," 格式
  for(i=1;i<NF;i++) {
    if($i ~ /^[0-9.]+$/ && $(i+1) ~ /us,?/) { us=$i+0 }
    if($i ~ /^[0-9.]+$/ && $(i+1) ~ /sy,?/) { sy=$i+0 }
  }
  print us+sy
}' $SAMPLE_FILE | sort -rn | head -5

echo ""
echo "=== All samples (chronological) ==="
cat -n $SAMPLE_FILE | head -30
