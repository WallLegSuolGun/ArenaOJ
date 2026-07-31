#!/bin/bash
# 实测：把 CPU 设为 0.5 核，运行一次代码，看 CPU 峰值是否 < 7%（约之前 1 核时的一半）
API="http://127.0.0.1:4000/api"

TOKEN=$(curl -s -X POST "$API/auth/login" -H "Content-Type: application/json" -d '{"username":"Archer","password":"admin123"}' | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))" 2>/dev/null)

echo "=== 设为 0.5 核并重建 ==="
curl -s -X PUT "$API/admin/config" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"judge_cpu_cores":"0.5"}' > /dev/null
curl -s -X POST "$API/admin/rebuild-warm-pool" -H "Authorization: Bearer $TOKEN"
echo ""
sleep 4

echo ""
echo "=== 启动 CPU 采样（100ms 间隔，共 5 秒）==="
SAMPLE_FILE=/tmp/cpu-05-samples.txt
> $SAMPLE_FILE
( for i in $(seq 1 50); do
    top -bn1 | grep "%Cpu" | head -1 >> $SAMPLE_FILE
    sleep 0.1
  done ) &
SAMPLER_PID=$!

sleep 1  # 先采 1s 空闲
echo "  Triggering Python run..."
RESP=$(curl -s -X POST "$API/submissions/run" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"language":"Python","code":"n=0\nfor i in range(1000000):\n    n+=i\nprint(n)","stdin":"","timeLimitMs":2000,"memoryLimitMB":128}')
echo "  Response: $(echo $RESP | head -c 200)"

wait $SAMPLER_PID

echo ""
echo "=== 0.5 核下 CPU 峰值（top 5 us+sy）==="
awk '{
  us=0; sy=0
  for(i=1;i<NF;i++) {
    if($i ~ /^[0-9.]+$/ && $(i+1) ~ /^us/) { us=$i+0 }
    if($i ~ /^[0-9.]+$/ && $(i+1) ~ /^sy/) { sy=$i+0 }
  }
  print us+sy
}' $SAMPLE_FILE | sort -rn | head -5

echo ""
echo "=== 恢复 1.0 核并实测 ==="
curl -s -X PUT "$API/admin/config" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"judge_cpu_cores":"1.0"}' > /dev/null
curl -s -X POST "$API/admin/rebuild-warm-pool" -H "Authorization: Bearer $TOKEN"
echo ""
sleep 4

SAMPLE_FILE2=/tmp/cpu-10-samples.txt
> $SAMPLE_FILE2
( for i in $(seq 1 50); do
    top -bn1 | grep "%Cpu" | head -1 >> $SAMPLE_FILE2
    sleep 0.1
  done ) &
SAMPLER_PID2=$!

sleep 1
echo "  Triggering Python run..."
curl -s -X POST "$API/submissions/run" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"language":"Python","code":"n=0\nfor i in range(1000000):\n    n+=i\nprint(n)","stdin":"","timeLimitMs":2000,"memoryLimitMB":128}' > /dev/null

wait $SAMPLER_PID2

echo ""
echo "=== 1.0 核下 CPU 峰值（top 5 us+sy）==="
awk '{
  us=0; sy=0
  for(i=1;i<NF;i++) {
    if($i ~ /^[0-9.]+$/ && $(i+1) ~ /^us/) { us=$i+0 }
    if($i ~ /^[0-9.]+$/ && $(i+1) ~ /^sy/) { sy=$i+0 }
  }
  print us+sy
}' $SAMPLE_FILE2 | sort -rn | head -5

echo ""
echo "=== 最终容器状态 ==="
for c in $(docker ps -q); do
  img=$(docker inspect -f '{{.Config.Image}}' $c 2>/dev/null)
  case "$img" in
    gcc*|python*|openjdk*|node*)
      name=$(docker inspect -f '{{.Name}}' $c | tr -d '/')
      q=$(docker inspect -f '{{.HostConfig.CpuQuota}}' $c)
      printf "  %-25s CPU=%.2fcore\n" "$name" "$(awk "BEGIN{print $q/100000}")"
      ;;
  esac
done
