#!/bin/bash
# 检查 QEMU/VM 状态，看是否能暂停或限制
echo "=== virsh 列表 ==="
virsh list --all 2>&1 | head -10

echo ""
echo "=== 运行中的 libvirt 域 ==="
for d in $(virsh list --name 2>/dev/null); do
  echo "--- $d ---"
  virsh dominfo "$d" 2>&1 | head -10
  echo ""
  echo "  CPU stats:"
  virsh cpu-stats "$d" 2>&1 | head -10
  echo ""
  echo "  VCPU pinning:"
  virsh vcpupin "$d" 2>&1 | head -10
done

echo ""
echo "=== QEMU 进程详情 ==="
PID=2630278
if [ -d /proc/$PID ]; then
  echo "  PID: $PID"
  echo "  进程名: $(cat /proc/$PID/comm 2>/dev/null)"
  echo "  启动时间: $(ps -o lstart= -p $PID 2>/dev/null)"
  echo "  CPU亲和性 (sched affinity):"
  taskset -p $PID 2>&1 | head -2
  echo ""
  echo "  cgroup:"
  cat /proc/$PID/cgroup 2>/dev/null | head -5
fi

echo ""
echo "=== cgroup v2 (machine.slice) ==="
systemctl status machine.slice --no-pager 2>&1 | head -10
ls /sys/fs/cgroup/machine.slice/ 2>/dev/null | head -10

echo ""
echo "=== 系统负载和 CPU 分配 ==="
uptime
echo ""
echo "  CPU 总核数: $(nproc)"
echo "  当前负载:"
top -bn1 | head -5

echo ""
echo "=== 所有 qemu/kvm 进程 ==="
ps aux | grep -E 'qemu|kvm' | grep -v grep | head -5
