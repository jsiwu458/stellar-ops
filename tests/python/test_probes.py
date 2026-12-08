"""Unit tests for the helper's system probes, with recorded sample data instead of live hardware.

Run: python3 -m unittest discover -s tests/python -v
"""
import importlib.util
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest import mock

HELPER = Path(__file__).resolve().parents[2] / "helper" / "stellar_helper.py"
_spec = importlib.util.spec_from_file_location("stellar_helper", HELPER)
sh = importlib.util.module_from_spec(_spec)
sys.modules["stellar_helper"] = sh
_spec.loader.exec_module(sh)


class NvidiaSmi(unittest.TestCase):
    ONE = "NVIDIA GeForce RTX 4080, 87, 11234, 16376, 72, 248.50, 320.00, 58, 2610\n"

    def test_one_gpu(self):
        self.assertEqual(sh.parse_nvidia_smi(self.ONE), [{
            "name": "NVIDIA GeForce RTX 4080", "util": 87.0, "mem_used": 11234.0, "mem_total": 16376.0,
            "temp": 72.0, "power": 248.5, "power_limit": 320.0, "fan": 58.0, "clock": 2610.0}])

    def test_unsupported_values_become_none(self):
        gpu = sh.parse_nvidia_smi("Tesla T4, 0, 0, 15360, 40, [N/A], 70.00, [Not Supported], 300\n")[0]
        self.assertIsNone(gpu["power"])
        self.assertIsNone(gpu["fan"])
        self.assertEqual(gpu["power_limit"], 70.0)

    def test_two_gpus_and_junk_lines(self):
        out = self.ONE + "garbage line\n\n" + self.ONE.replace("RTX 4080", "RTX 3060")
        self.assertEqual([g["name"] for g in sh.parse_nvidia_smi(out)], ["NVIDIA GeForce RTX 4080", "NVIDIA GeForce RTX 3060"])

    def test_empty_output(self):
        self.assertEqual(sh.parse_nvidia_smi(""), [])

    def test_unrunnable_nvidia_smi_gives_none(self):
        self.assertIsNone(sh.query_gpus("/nonexistent/nvidia-smi"))


class Disks(unittest.TestCase):
    @staticmethod
    def part(mount, fs="ext4", device="/dev/sda1"):
        return NS(mountpoint=mount, fstype=fs, device=device)

    def usage_table(self, table):
        def usage(mount):
            if table[mount] is OSError:
                raise PermissionError(mount)
            total, used = table[mount]
            return NS(total=total, used=used, percent=round(used / total * 100, 1))
        return usage

    def test_filters_pseudo_small_duplicate_and_unreadable_volumes(self):
        parts = [self.part("/"), self.part("/home"), self.part("/run", "tmpfs"), self.part("/snap/core/1", "squashfs", "/dev/loop3"),
                 self.part("/media/iso", "iso9660", "/dev/loop7"), self.part("/boot/efi", "vfat"), self.part("/tiny"),
                 self.part("/bind-of-home"), self.part("/locked"), self.part("D:\\", "NTFS", "D:\\")]
        usage = self.usage_table({"/": (500e9, 100e9), "/home": (2e12, 1.5e12), "/tiny": (5e8, 1e8),
                                  "/bind-of-home": (2e12, 1.5e12), "/locked": OSError, "D:\\": (1e12, 2.5e11)})
        disks = sh.list_disks(parts, usage)
        self.assertEqual([d["mount"] for d in disks], ["/", "/home", "D:\\"])
        self.assertEqual(disks[1], {"mount": "/home", "fs": "ext4", "total": 2e12, "used": 1.5e12, "percent": 75.0})


class IoRates(unittest.TestCase):
    def sample(self, t, rx, tx, read=None, write=None):
        disk = None if read is None else NS(read_bytes=read, write_bytes=write)
        return sh.IoSample(t, NS(bytes_recv=rx, bytes_sent=tx), disk)

    def test_first_sample_has_no_rates(self):
        self.assertEqual(sh.io_rates(None, self.sample(10, 0, 0)), {})

    def test_rates_per_second(self):
        r = sh.io_rates(self.sample(10, 1000, 500, 0, 0), self.sample(12, 5000, 900, 4096, 2048))
        self.assertEqual(r, {"net_rx": 2000.0, "net_tx": 200.0, "disk_read": 2048.0, "disk_write": 1024.0})

    def test_without_disk_counters(self):
        self.assertEqual(set(sh.io_rates(self.sample(0, 0, 0), self.sample(1, 10, 10))), {"net_rx", "net_tx"})

    def test_clock_standing_still_does_not_divide_by_zero(self):
        self.assertGreater(sh.io_rates(self.sample(5, 0, 0), self.sample(5, 10, 0))["net_rx"], 0)


class Temperatures(unittest.TestCase):
    def test_conversion(self):
        e = lambda label, current, high=None, critical=None: NS(label=label, current=current, high=high, critical=critical)  # noqa: E731
        raw = {"coretemp": [e("Package id 0", 54.0, 80.0, 100.0), e("Core 0", 0.0)], "acpitz": [e("", 40.0)], "nvme": [e("Composite", None)]}
        self.assertEqual(sh.convert_temps(raw), [
            {"chip": "coretemp", "label": "Package id 0", "current": 54.0, "high": 80.0, "critical": 100.0},
            {"chip": "acpitz", "label": "acpitz", "current": 40.0, "high": None, "critical": None}])

    @unittest.skipUnless(sh.HAVE_PSUTIL, "needs psutil")
    def test_unreadable_sensors_give_empty_list(self):
        with mock.patch.object(sh.psutil, "sensors_temperatures", side_effect=OSError("hwmon"), create=True):
            self.assertEqual(sh.temperatures(), [])

    @unittest.skipUnless(sh.HAVE_PSUTIL, "needs psutil")
    def test_unsupported_cpu_freq_gives_none(self):
        with mock.patch.object(sh.psutil, "cpu_freq", side_effect=NotImplementedError):
            self.assertIsNone(sh.cpu_freq())


class CpuModel(unittest.TestCase):
    def test_falls_back_when_unreadable(self):
        with mock.patch("builtins.open", side_effect=PermissionError), mock.patch.object(sh.platform, "processor", return_value=""):
            if sys.platform.startswith("linux"):
                self.assertEqual(sh.cpu_model(), "UNKNOWN CPU")

    def test_returns_a_name(self):
        self.assertTrue(sh.cpu_model())


@unittest.skipUnless(sh.HAVE_PSUTIL, "needs psutil")
class SamplerOutput(unittest.TestCase):
    """One real sample on this machine has every field the display reads, with the right types."""

    def test_sample_structure(self):
        s = sh.Sampler()
        s.sample(0)
        s.sample(1)
        d = s.snapshot()
        self.assertEqual(set(d), {"version", "os", "host", "cpu_model", "cores_physical", "cores_logical", "boot_time", "time",
                                  "uptime", "cpu", "memory", "disks", "io", "net_total", "temps", "gpus", "processes", "battery"})
        self.assertEqual(set(d["cpu"]), {"percent", "per_core", "freq", "load"})
        self.assertEqual(set(d["memory"]), {"total", "used", "percent", "swap_total", "swap_used", "swap_percent"})
        self.assertEqual(set(d["io"]), {"net_rx", "net_tx"} | ({"disk_read", "disk_write"} if sh.disk_io_counters() else set()))
        for disk in d["disks"]:
            self.assertEqual(set(disk), {"mount", "fs", "total", "used", "percent"})
        self.assertIsInstance(d["cpu"]["percent"], float)


if __name__ == "__main__":
    unittest.main()
