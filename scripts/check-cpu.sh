#!/bin/bash
echo "=== Running containers ==="
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
echo ""
echo "=== CPU/Mem limits per container ==="
for c in $(docker ps -q); do
  name=$(docker inspect -f '{{.Name}}' $c | tr -d '/')
  quota=$(docker inspect -f '{{.HostConfig.CpuQuota}}' $c)
  mem=$(docker inspect -f '{{.HostConfig.Memory}}' $c)
  cores=$((quota/100000))
  memMB=$((mem/1024/1024))
  printf "%-30s CPU=%d core Mem=%dMB\n" "$name" "$cores" "$memMB"
done
echo ""
echo "=== Top processes by CPU ==="
ps aux --sort=-%cpu | head -10
echo ""
echo "=== Idle CPU baseline (1 sample) ==="
top -bn1 | head -5
