#!/bin/bash
# E2E test: 修改 CPU 为 0.5 核，触发重建，验证容器 CpuQuota=50000
API="http://127.0.0.1:4000/api"

echo "=== Login ==="
TOKEN=$(curl -s -X POST "$API/auth/login" -H "Content-Type: application/json" -d '{"username":"Archer","password":"admin123"}' | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))" 2>/dev/null)
[ -z "$TOKEN" ] && { echo "LOGIN FAIL"; exit 1; }
echo "Token OK"

echo ""
echo "=== Step 1: Save judge_cpu_cores=0.5 via PUT /api/admin/config ==="
curl -s -X PUT "$API/admin/config" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"judge_cpu_cores":"0.5"}'
echo ""

echo ""
echo "=== Step 2: Verify config saved ==="
curl -s "$API/admin/config" -H "Authorization: Bearer $TOKEN" | python3 -c "import sys,json; d=json.load(sys.stdin); print('judge_cpu_cores:', d.get('judge_cpu_cores','MISSING'))"

echo ""
echo "=== Step 3: Verify cache invalidated (judge-config returns 0.5) ==="
curl -s "$API/admin/judge-config" -H "Authorization: Bearer $TOKEN"
echo ""

echo ""
echo "=== Step 4: Trigger rebuild ==="
RESULT=$(curl -s -X POST "$API/admin/rebuild-warm-pool" -H "Authorization: Bearer $TOKEN")
echo "$RESULT"

echo ""
echo "=== Step 5: Wait 5s for containers to settle ==="
sleep 5

echo ""
echo "=== Step 6: Verify new containers have CPU=0.5 core ==="
for c in $(docker ps -q); do
  img=$(docker inspect -f '{{.Config.Image}}' $c 2>/dev/null)
  case "$img" in
    gcc*|python*|openjdk*|node*)
      name=$(docker inspect -f '{{.Name}}' $c | tr -d '/')
      q=$(docker inspect -f '{{.HostConfig.CpuQuota}}' $c)
      m=$(docker inspect -f '{{.HostConfig.Memory}}' $c)
      printf "  %-25s CPU=%.2fcore (quota=%s) Mem=%dMB\n" "$name" "$(awk "BEGIN{print $q/100000}")" "$q" "$((m/1024/1024))"
      ;;
  esac
done

echo ""
echo "=== Step 7: Restore to 1.0 core and rebuild ==="
curl -s -X PUT "$API/admin/config" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"judge_cpu_cores":"1.0"}' > /dev/null
RESULT2=$(curl -s -X POST "$API/admin/rebuild-warm-pool" -H "Authorization: Bearer $TOKEN")
echo "$RESULT2"

echo ""
sleep 4
echo "=== Final: containers restored to 1.0 core ==="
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
