#!/bin/bash
# 检查多次运行后的容器状态
echo "=== Running OJ containers ==="
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' | grep -E 'gcc|python|openjdk|node|NAMES'

echo ""
echo "=== Container details ==="
for c in $(docker ps -q); do
  image=$(docker inspect -f '{{.Config.Image}}' $c)
  case "$image" in
    *gcc*|*python*|*openjdk*|*node*)
      name=$(docker inspect -f '{{.Name}}' $c | tr -d '/')
      quota=$(docker inspect -f '{{.HostConfig.CpuQuota}}' $c)
      period=$(docker inspect -f '{{.HostConfig.CpuPeriod}}' $c)
      mem=$(docker inspect -f '{{.HostConfig.Memory}}' $c)
      state=$(docker inspect -f '{{.State.Status}}' $c)
      pid=$(docker inspect -f '{{.State.Pid}}' $c)
      restarts=$(docker inspect -f '{{.RestartCount}}' $c)
      cores=$(awk "BEGIN{printf \"%.2f\", $quota/$period}")
      echo "$name:"
      echo "  Image: $image"
      echo "  State: $state (PID=$pid)"
      echo "  CPU: ${cores} core (quota=$quota, period=$period)"
      echo "  Memory: $((mem/1024/1024))MB"
      echo "  Restarts: $restarts"
      # 工作目录是否还有残留文件
      workdir=$(docker inspect -f '{{range .Mounts}}{{.Source}}{{end}}' $c)
      if [ -n "$workdir" ] && [ -d "$workdir" ]; then
        files=$(ls -1 "$workdir" 2>/dev/null | wc -l)
        echo "  WorkDir files: $files ($workdir)"
      fi
      echo ""
      ;;
  esac
done

echo "=== System load ==="
uptime
echo ""
free -h | head -3
echo ""
echo "=== Top 5 by CPU ==="
ps aux --sort=-%cpu | head -6
