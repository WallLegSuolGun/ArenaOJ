#!/bin/bash
echo "=== Before cleanup: OJ containers ==="
docker ps --format '{{.Names}} {{.Status}} {{.Image}}' | grep -E 'gcc|python|openjdk|node' | head -30

echo ""
echo "=== Cleaning 2-core orphan containers (preserving 1-core warm pool) ==="
REMOVED=0
KEPT=0
for c in $(docker ps -q); do
  name=$(docker inspect -f '{{.Name}}' $c | tr -d '/')
  quota=$(docker inspect -f '{{.HostConfig.CpuQuota}}' $c)
  image=$(docker inspect -f '{{.Config.Image}}' $c)
  case "$image" in
    *gcc*|*python*|*openjdk*|*node*)
      if [ "$quota" = "200000" ]; then
        echo "  REMOVING $name (CPU=2core, image=$image)"
        docker rm -f "$name" > /dev/null 2>&1
        REMOVED=$((REMOVED+1))
      else
        echo "  KEEPING $name (CPU=$((quota/100000))core, image=$image)"
        KEPT=$((KEPT+1))
      fi
      ;;
  esac
done

echo ""
echo "=== Summary: removed=$REMOVED kept=$KEPT ==="
echo ""
echo "=== After cleanup ==="
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' | head -20

echo ""
echo "=== Memory status (free -h) ==="
free -h

echo ""
echo "=== CPU baseline (idle) ==="
top -bn1 | head -5
