#!/usr/bin/env python3
"""
Fleet's Mercy / Space Pirate's Arena — Local Network Diagnostics Script

Isolates latency, jitter, packet loss, Wi-Fi power-save spikes, DNS/TLS overhead,
Cloudflare PoP routing, and backend Server-Timing across every hop from this machine
to the live Arena endpoint.

Zero external dependencies (Python 3 stdlib + standard Linux CLI tools with fallbacks).

Usage:
  python3 scripts/network_diagnostics.py
  python3 scripts/network_diagnostics.py --samples 40 --lan-host 192.168.1.50
  python3 scripts/network_diagnostics.py --url https://spa.streetcode101.com --json
"""

from __future__ import annotations

import argparse
import datetime
import http.client
import json
import math
import os
import platform
import re
import shutil
import socket
import ssl
import subprocess
import sys
import time
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_URL = "https://spa.streetcode101.com"


def round2(val: Optional[float]) -> Optional[float]:
    if val is None or not math.isfinite(val):
        return None
    return round(val, 2)


def percentile(sorted_vals: List[float], pct: float) -> Optional[float]:
    if not sorted_vals:
        return None
    idx = min(len(sorted_vals) - 1, max(0, math.ceil(len(sorted_vals) * pct) - 1))
    return sorted_vals[idx]


def summarize_ms(values: List[float], spike_thresholds: Tuple[float, ...] = (100.0, 200.0)) -> Dict[str, Any]:
    clean = [v for v in values if math.isfinite(v) and v >= 0]
    if not clean:
        return {
            "count": 0,
            "minMs": None,
            "avgMs": None,
            "p50Ms": None,
            "p95Ms": None,
            "maxMs": None,
            "jitterAvgMs": None,
            "jitterP95Ms": None,
            "jitterMaxMs": None,
            "spikes": {f"gt{int(t)}ms": 0 for t in spike_thresholds},
        }
    s = sorted(clean)
    jitters = [abs(clean[i] - clean[i - 1]) for i in range(1, len(clean))]
    js = sorted(jitters)
    return {
        "count": len(clean),
        "minMs": round2(s[0]),
        "avgMs": round2(sum(clean) / len(clean)),
        "p50Ms": round2(percentile(s, 0.50)),
        "p95Ms": round2(percentile(s, 0.95)),
        "maxMs": round2(s[-1]),
        "jitterAvgMs": round2(sum(jitters) / len(jitters)) if jitters else 0.0,
        "jitterP95Ms": round2(percentile(js, 0.95)) if js else 0.0,
        "jitterMaxMs": round2(js[-1]) if js else 0.0,
        "spikes": {f"gt{int(t)}ms": sum(1 for v in clean if v > t) for t in spike_thresholds},
    }


def run_cmd(cmd: List[str], timeout_sec: float = 15.0) -> Tuple[int, str, str]:
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            check=False,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except FileNotFoundError:
        return 127, "", f"command not found: {cmd[0]}"
    except subprocess.TimeoutExpired as exc:
        out = exc.stdout.decode("utf-8", "replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        err = exc.stderr.decode("utf-8", "replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")
        return 124, out, err or f"timed out after {timeout_sec}s"
    except Exception as exc:  # pragma: no cover
        return 1, "", str(exc)


def mask_ip(ip_str: Optional[str], include_ip: bool) -> Optional[str]:
    if not ip_str:
        return None
    if include_ip:
        return ip_str
    if ":" in ip_str:
        parts = ip_str.split(":")
        return ":".join(parts[:3]) + "::***"
    parts = ip_str.split(".")
    if len(parts) == 4:
        return f"{parts[0]}.{parts[1]}.x.x"
    return "***"


def inspect_local_network(include_ip: bool) -> Dict[str, Any]:
    info: Dict[str, Any] = {
        "hostname": socket.gethostname(),
        "os": f"{platform.system()} {platform.release()}",
        "interface": None,
        "linkType": "unknown",
        "gatewayIp": None,
        "localIp": None,
        "wifi": None,
    }

    if shutil.which("ip"):
        rc, out, _ = run_cmd(["ip", "route", "get", "1.1.1.1"], timeout_sec=3.0)
        if rc == 0 and out:
            m_gw = re.search(r"\bvia\s+(\S+)", out)
            m_dev = re.search(r"\bdev\s+(\S+)", out)
            m_src = re.search(r"\bsrc\s+(\S+)", out)
            if m_gw:
                info["gatewayIp"] = m_gw.group(1)
            if m_dev:
                info["interface"] = m_dev.group(1)
            if m_src:
                info["localIp"] = m_src.group(1) if include_ip else mask_ip(m_src.group(1), False)

        if not info["gatewayIp"]:
            rc2, out2, _ = run_cmd(["ip", "route", "show", "default"], timeout_sec=3.0)
            if rc2 == 0 and out2:
                m_gw = re.search(r"\bvia\s+(\S+)", out2)
                m_dev = re.search(r"\bdev\s+(\S+)", out2)
                if m_gw:
                    info["gatewayIp"] = m_gw.group(1)
                if m_dev and not info["interface"]:
                    info["interface"] = m_dev.group(1)

    iface = info["interface"]
    if iface:
        is_wifi = os.path.isdir(f"/sys/class/net/{iface}/wireless") or iface.startswith(("wl", "wlan"))
        info["linkType"] = "wifi" if is_wifi else "ethernet_or_virtual"

        if is_wifi:
            wifi: Dict[str, Any] = {
                "ssid": None,
                "freqMhz": None,
                "band": None,
                "signalDbm": None,
                "rxBitrate": None,
                "txBitrate": None,
                "powerSave": None,
            }
            if shutil.which("iw"):
                rc_l, out_l, _ = run_cmd(["iw", "dev", iface, "link"], timeout_sec=3.0)
                if rc_l == 0 and out_l:
                    m_ssid = re.search(r"SSID:\s*(.+)", out_l)
                    m_freq = re.search(r"freq:\s*(\d+(?:\.\d+)?)", out_l)
                    m_sig = re.search(r"signal:\s*(-?\d+)\s*dBm", out_l)
                    m_rx = re.search(r"rx bitrate:\s*(.+)", out_l)
                    m_tx = re.search(r"tx bitrate:\s*(.+)", out_l)
                    if m_ssid:
                        wifi["ssid"] = m_ssid.group(1).strip() if include_ip else "<redacted>"
                    if m_freq:
                        freq = float(m_freq.group(1))
                        wifi["freqMhz"] = round2(freq)
                        if freq < 3000:
                            wifi["band"] = "2.4GHz"
                        elif freq < 5900:
                            wifi["band"] = "5GHz"
                        else:
                            wifi["band"] = "6GHz"
                    if m_sig:
                        wifi["signalDbm"] = int(m_sig.group(1))
                    if m_rx:
                        wifi["rxBitrate"] = m_rx.group(1).strip()
                    if m_tx:
                        wifi["txBitrate"] = m_tx.group(1).strip()

                rc_ps, out_ps, _ = run_cmd(["iw", "dev", iface, "get", "power_save"], timeout_sec=3.0)
                if rc_ps == 0 and out_ps:
                    m_ps = re.search(r"Power save:\s*(\S+)", out_ps, re.IGNORECASE)
                    if m_ps:
                        wifi["powerSave"] = m_ps.group(1).lower()
            info["wifi"] = wifi

    return info


def probe_icmp(target: str, count: int, interval_sec: float) -> Dict[str, Any]:
    if not shutil.which("ping"):
        return {"target": target, "available": False, "error": "ping binary not found"}

    # Linux iputils ping allows interval >= 0.2s for non-root users.
    safe_interval = max(0.2, interval_sec)
    timeout_sec = max(10.0, count * safe_interval + 8.0)
    cmd = ["ping", "-n", "-c", str(count), "-i", f"{safe_interval:.2f}", "-W", "2", target]
    rc, out, err = run_cmd(cmd, timeout_sec=timeout_sec)

    # Fallback if a platform rejects -i < 1.0 without CAP_NET_RAW
    if rc != 0 and not out and ("interval" in err.lower() or "privilege" in err.lower()):
        cmd = ["ping", "-n", "-c", str(min(count, 15)), "-W", "2", target]
        rc, out, err = run_cmd(cmd, timeout_sec=max(15.0, min(count, 15) + 8.0))

    rtts = [float(m.group(1)) for m in re.finditer(r"time[=<]([0-9.]+)\s*ms", out)]
    loss_pct: Optional[float] = None
    m_loss = re.search(r"([0-9.]+)%\s+packet loss", out)
    if m_loss:
        loss_pct = round2(float(m_loss.group(1)))

    resolved_ip: Optional[str] = None
    m_ip = re.search(r"PING\s+\S+\s+\(([^)]+)\)", out)
    if m_ip:
        resolved_ip = m_ip.group(1)

    stats = summarize_ms(rtts)
    return {
        "target": target,
        "resolvedIp": resolved_ip,
        "available": True,
        "exitCode": rc,
        "lossPct": loss_pct,
        **stats,
        "samplesMs": [round2(v) for v in rtts],
        "error": err.strip() if (rc != 0 and not rtts and err.strip()) else None,
    }


def probe_dns(host: str) -> Dict[str, Any]:
    t0 = time.perf_counter()
    try:
        infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        dur_ms = (time.perf_counter() - t0) * 1000.0
        ips = sorted({item[4][0] for item in infos})
        return {"host": host, "ok": True, "resolveMs": round2(dur_ms), "addresses": ips}
    except Exception as exc:
        dur_ms = (time.perf_counter() - t0) * 1000.0
        return {"host": host, "ok": False, "resolveMs": round2(dur_ms), "error": str(exc), "addresses": []}


def probe_cloudflare_trace(base_url: str, include_ip: bool) -> Dict[str, Any]:
    parsed = urllib.parse.urlparse(base_url)
    host = parsed.hostname or ""
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    conn: Optional[http.client.HTTPConnection] = None
    t0 = time.perf_counter()
    try:
        if parsed.scheme == "https":
            conn = http.client.HTTPSConnection(host, port, timeout=6.0, context=ssl.create_default_context())
        else:
            conn = http.client.HTTPConnection(host, port, timeout=6.0)
        conn.request("GET", "/cdn-cgi/trace", headers={"Cache-Control": "no-store", "User-Agent": "spa-net-diag/1.0"})
        resp = conn.getresponse()
        body = resp.read().decode("utf-8", "replace")
        dur_ms = (time.perf_counter() - t0) * 1000.0
        kv: Dict[str, str] = {}
        for line in body.splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                kv[k.strip()] = v.strip()
        return {
            "ok": resp.status == 200,
            "status": resp.status,
            "totalMs": round2(dur_ms),
            "colo": kv.get("colo"),
            "http": kv.get("http"),
            "tls": kv.get("tls"),
            "loc": kv.get("loc"),
            "warp": kv.get("warp"),
            "clientIp": mask_ip(kv.get("ip"), include_ip),
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        if conn is not None:
            conn.close()


def probe_cold_curl(ping_url: str) -> Dict[str, Any]:
    if not shutil.which("curl"):
        return {"available": False, "error": "curl not found"}

    fmt = (
        '{"httpCode":%{http_code},"httpVersion":"%{http_version}",'
        '"remoteIp":"%{remote_ip}","dnsMs":%{time_namelookup},'
        '"connectMs":%{time_connect},"tlsMs":%{time_appconnect},'
        '"ttfbMs":%{time_starttransfer},"totalMs":%{time_total}}'
    )
    rc, out, err = run_cmd(
        [
            "curl",
            "-sS",
            "-o",
            os.devnull,
            "-D",
            "-",
            "-w",
            "\n__CURL_JSON__" + fmt,
            "--max-time",
            "8",
            "-H",
            "Cache-Control: no-store",
            ping_url,
        ],
        timeout_sec=10.0,
    )
    if rc != 0:
        return {"available": True, "ok": False, "error": err.strip() or f"curl exited {rc}"}

    parts = out.split("__CURL_JSON__", 1)
    headers_raw = parts[0] if parts else ""
    metrics_raw = parts[1].strip() if len(parts) > 1 else "{}"

    cf_ray: Optional[str] = None
    server_timing: Optional[str] = None
    for line in headers_raw.splitlines():
        low = line.lower()
        if low.startswith("cf-ray:"):
            cf_ray = line.split(":", 1)[1].strip()
        elif low.startswith("server-timing:"):
            server_timing = line.split(":", 1)[1].strip()

    try:
        m = json.loads(metrics_raw)
    except Exception as exc:
        return {"available": True, "ok": False, "error": f"parse error: {exc}"}

    dns_ms = float(m.get("dnsMs", 0.0)) * 1000.0
    conn_ms = float(m.get("connectMs", 0.0)) * 1000.0
    tls_ms = float(m.get("tlsMs", 0.0)) * 1000.0
    ttfb_ms = float(m.get("ttfbMs", 0.0)) * 1000.0
    total_ms = float(m.get("totalMs", 0.0)) * 1000.0

    return {
        "available": True,
        "ok": int(m.get("httpCode", 0)) == 200,
        "httpCode": m.get("httpCode"),
        "httpVersion": m.get("httpVersion"),
        "remoteIp": m.get("remoteIp"),
        "cfRay": cf_ray,
        "serverTiming": server_timing,
        "dnsMs": round2(dns_ms),
        "tcpHandshakeMs": round2(max(0.0, conn_ms - dns_ms)),
        "tlsHandshakeMs": round2(max(0.0, tls_ms - conn_ms)) if tls_ms > 0 else 0.0,
        "requestToFirstByteMs": round2(max(0.0, ttfb_ms - (tls_ms if tls_ms > 0 else conn_ms))),
        "totalMs": round2(total_ms),
    }


def parse_server_timing_app_ms(header_val: Optional[str]) -> Optional[float]:
    if not header_val:
        return None
    m = re.search(r"app\s*;\s*dur\s*=\s*([0-9.]+)", header_val, re.IGNORECASE)
    if not m:
        return None
    try:
        return float(m.group(1))
    except ValueError:
        return None


def probe_http_keepalive(base_url: str, samples: int, interval_ms: int) -> Dict[str, Any]:
    parsed = urllib.parse.urlparse(base_url)
    host = parsed.hostname or ""
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    base_path = parsed.path.rstrip("/")
    path = f"{base_path}/api/diagnostics/ping"
    ssl_ctx = ssl.create_default_context() if parsed.scheme == "https" else None

    def make_conn() -> http.client.HTTPConnection:
        if parsed.scheme == "https":
            return http.client.HTTPSConnection(host, port, timeout=6.0, context=ssl_ctx)
        return http.client.HTTPConnection(host, port, timeout=6.0)

    conn = make_conn()
    rtts: List[float] = []
    server_ms_list: List[float] = []
    network_ms_list: List[float] = []
    clock_skews: List[float] = []
    errors: List[str] = []
    reconnects = 0
    cf_rays: List[str] = []

    try:
        # Warm-up request to establish TLS + HTTP keep-alive socket before measuring steady-state RTT
        warm_ms: Optional[float] = None
        t_w = time.perf_counter()
        try:
            conn.request("GET", path, headers={"Cache-Control": "no-store", "Connection": "keep-alive"})
            resp = conn.getresponse()
            _ = resp.read()
            warm_ms = round2((time.perf_counter() - t_w) * 1000.0)
        except Exception as exc:
            errors.append(f"warmup: {exc}")
            conn.close()
            conn = make_conn()
            reconnects += 1

        for i in range(samples):
            t0 = time.perf_counter()
            wall_start_ms = time.time() * 1000.0
            try:
                conn.request("GET", path, headers={"Cache-Control": "no-store", "Connection": "keep-alive"})
                resp = conn.getresponse()
                body = resp.read()
                rtt_ms = (time.perf_counter() - t0) * 1000.0
                wall_mid_ms = wall_start_ms + rtt_ms * 0.5

                if resp.status != 200:
                    errors.append(f"sample {i}: HTTP {resp.status}")
                else:
                    rtts.append(rtt_ms)
                    st_ms = parse_server_timing_app_ms(resp.getheader("Server-Timing"))
                    if st_ms is not None:
                        server_ms_list.append(st_ms)
                        network_ms_list.append(max(0.0, rtt_ms - st_ms))
                    ray = resp.getheader("CF-Ray")
                    if ray:
                        pop = ray.split("-")[-1]
                        if pop not in cf_rays:
                            cf_rays.append(pop)
                    try:
                        payload = json.loads(body.decode("utf-8", "replace"))
                        if isinstance(payload.get("serverTimeMs"), (int, float)):
                            clock_skews.append(wall_mid_ms - float(payload["serverTimeMs"]))
                    except Exception:
                        pass
            except Exception as exc:
                errors.append(f"sample {i}: {exc}")
                try:
                    conn.close()
                except Exception:
                    pass
                conn = make_conn()
                reconnects += 1

            if i + 1 < samples and interval_ms > 0:
                time.sleep(interval_ms / 1000.0)
    finally:
        try:
            conn.close()
        except Exception:
            pass

    return {
        "url": f"{base_url.rstrip('/')}/api/diagnostics/ping",
        "samplesRequested": samples,
        "warmupMs": warm_ms,
        "reconnects": reconnects,
        "errorCount": len(errors),
        "errors": errors[:5],
        "cfPops": cf_rays,
        "rtt": summarize_ms(rtts),
        "serverMs": summarize_ms(server_ms_list, spike_thresholds=(5.0, 20.0)),
        "networkMs": summarize_ms(network_ms_list),
        "estimatedClockSkewMs": round2(sum(clock_skews) / len(clock_skews)) if clock_skews else None,
        "samplesMs": [round2(v) for v in rtts],
    }


def probe_path_trace(host: str) -> Dict[str, Any]:
    if shutil.which("traceroute"):
        rc, out, err = run_cmd(["traceroute", "-n", "-m", "15", "-q", "2", "-w", "1", host], timeout_sec=20.0)
        lines = [ln.rstrip() for ln in out.splitlines() if ln.strip()]
        return {"tool": "traceroute", "exitCode": rc, "lines": lines[:20], "error": err.strip() or None}
    if shutil.which("tracepath"):
        rc, out, err = run_cmd(["tracepath", "-n", "-m", "15", host], timeout_sec=20.0)
        lines = [ln.rstrip() for ln in out.splitlines() if ln.strip()]
        return {"tool": "tracepath", "exitCode": rc, "lines": lines[:20], "error": err.strip() or None}
    return {"tool": None, "lines": [], "error": "neither traceroute nor tracepath installed"}


def build_verdict(report: Dict[str, Any]) -> Dict[str, Any]:
    findings: List[str] = []
    primary = "HEALTHY_WAN"

    local = report.get("localNetwork") or {}
    wifi = local.get("wifi") or {}
    gw = report.get("icmp", {}).get("gateway") or {}
    isp = report.get("icmp", {}).get("cloudflareDns") or {}
    app = report.get("httpKeepAlive") or {}
    app_rtt = app.get("rtt") or {}
    app_srv = app.get("serverMs") or {}

    if wifi.get("powerSave") == "on":
        findings.append(
            f"Linux Wi-Fi power_save is ON on {local.get('interface')} — major cause of periodic 100-350ms spikes."
        )
    if wifi.get("band") == "2.4GHz":
        findings.append("Connected on 2.4GHz Wi-Fi band — prone to congestion/jitter spikes vs 5GHz or Ethernet.")
    if isinstance(wifi.get("signalDbm"), int) and wifi["signalDbm"] < -70:
        findings.append(f"Weak Wi-Fi signal ({wifi['signalDbm']} dBm) — retransmissions increase jitter.")

    gw_p95 = gw.get("p95Ms")
    gw_jit = gw.get("jitterP95Ms")
    gw_loss = gw.get("lossPct") or 0.0
    isp_p95 = isp.get("p95Ms")
    isp_jit = isp.get("jitterP95Ms")
    isp_loss = isp.get("lossPct") or 0.0
    app_p95 = app_rtt.get("p95Ms")
    app_jit = app_rtt.get("jitterP95Ms")
    srv_p95 = app_srv.get("p95Ms")

    local_bad = (
        (gw_p95 is not None and gw_p95 > 25.0)
        or (gw_jit is not None and gw_jit > 15.0)
        or gw_loss > 0.0
    )
    isp_bad = (
        (isp_p95 is not None and isp_p95 > 80.0)
        or (isp_jit is not None and isp_jit > 25.0)
        or isp_loss > 0.0
    )
    app_bad = (
        (app_p95 is not None and app_p95 > 160.0)
        or (app_jit is not None and app_jit > 35.0)
    )

    if srv_p95 is not None and srv_p95 > 15.0:
        primary = "BACKEND_SERVER_LATENCY"
        findings.append(f"Backend Server-Timing p95 is elevated ({srv_p95}ms).")
    elif local_bad:
        primary = "LOCAL_WIFI_OR_ROUTER"
        findings.append(
            f"Gateway hop is jittery/slow (p95={gw_p95}ms, jitterP95={gw_jit}ms, loss={gw_loss}%) — bottleneck is local Wi-Fi or router."
        )
    elif isp_bad:
        primary = "CLIENT_ISP_LINK"
        findings.append(
            f"Gateway is clean (p95={gw_p95}ms), but 1.1.1.1 shows elevated latency/jitter (p95={isp_p95}ms, jitterP95={isp_jit}ms, loss={isp_loss}%) — client ISP link issue."
        )
    elif app_bad:
        primary = "CLOUDFLARE_OR_PI_TUNNEL"
        findings.append(
            f"Gateway (p95={gw_p95}ms) & 1.1.1.1 (p95={isp_p95}ms) are clean, but app ping shows p95={app_p95}ms / jitterP95={app_jit}ms (server={srv_p95}ms) — issue is Cloudflare Tunnel (cloudflared protocol/PoP) or Pi uplink."
        )
    else:
        findings.append(
            f"All hops look stable (gateway p95={gw_p95}ms, 1.1.1.1 p95={isp_p95}ms, app p95={app_p95}ms, jitterP95={app_jit}ms)."
        )

    lan_icmp = report.get("icmp", {}).get("lanHost")
    if lan_icmp and lan_icmp.get("p95Ms") is not None and app_p95 is not None:
        if lan_icmp["p95Ms"] < 10.0 and app_p95 > 60.0:
            findings.append(
                f"Direct LAN host is {lan_icmp['p95Ms']}ms vs {app_p95}ms via Cloudflare — hairpin routing adds ~{round2(app_p95 - lan_icmp['p95Ms'])}ms."
            )

    return {
        "primaryCategory": primary,
        "findings": findings,
        "optionalPiChecks": [
            "ip route get 1.1.1.1 && iw dev wlan0 link 2>/dev/null || true",
            "journalctl -u cloudflared -n 40 --no-pager | grep -Ei 'protocol|quic|http2|conn|error|location'",
            "ping -c 20 -i 0.2 1.1.1.1",
        ],
    }


def print_summary(report: Dict[str, Any], out_path: Optional[str]) -> None:
    local = report["localNetwork"]
    wifi = local.get("wifi")
    cf = report["cloudflareTrace"]
    cold = report["coldHttp"]
    app = report["httpKeepAlive"]
    gw = report["icmp"].get("gateway")
    isp = report["icmp"].get("cloudflareDns")
    tgt = report["icmp"].get("targetHost")
    lan = report["icmp"].get("lanHost")
    verdict = report["verdict"]

    def fmt_row(label: str, d: Optional[Dict[str, Any]], extra: str = "") -> str:
        if not d:
            return f"  {label:<22} (skipped)"
        if d.get("count", 0) == 0:
            return f"  {label:<22} NO DATA ({d.get('error') or 'unreachable'})"
        loss = f" loss={d['lossPct']}%" if d.get("lossPct") is not None else ""
        return (
            f"  {label:<22} avg={d['avgMs']}ms  p50={d['p50Ms']}ms  p95={d['p95Ms']}ms  "
            f"max={d['maxMs']}ms  jitAvg={d['jitterAvgMs']}ms  jitP95={d['jitterP95Ms']}ms{loss}{extra}"
        )

    print("\n=== Space Pirate's Arena — Network Diagnostics ===")
    print(f"Captured : {report['capturedAt']}")
    print(f"Target   : {report['targetUrl']}  (DNS {report['dns'].get('resolveMs')}ms -> {report['dns'].get('addresses')})")
    link_desc = f"{local.get('interface') or '?'} ({local.get('linkType')}) gw={local.get('gatewayIp') or '?'}"
    if wifi:
        link_desc += (
            f" | band={wifi.get('band') or '?'} sig={wifi.get('signalDbm')}dBm "
            f"power_save={wifi.get('powerSave') or '?'}"
        )
    print(f"Local    : {link_desc}")
    if cf.get("ok"):
        print(f"CF Edge  : colo={cf.get('colo')} http={cf.get('http')} tls={cf.get('tls')} loc={cf.get('loc')} warp={cf.get('warp')}")
    if cold.get("ok"):
        print(
            f"Cold TLS : total={cold.get('totalMs')}ms (dns={cold.get('dnsMs')}ms tcp={cold.get('tcpHandshakeMs')}ms "
            f"tls={cold.get('tlsHandshakeMs')}ms ttfb={cold.get('requestToFirstByteMs')}ms) http={cold.get('httpVersion')} cf-ray={cold.get('cfRay')}"
        )

    print("\nHop-by-Hop Latency & Jitter:")
    print(fmt_row("1. Router Gateway", gw))
    print(fmt_row("2. Cloudflare 1.1.1.1", isp))
    print(fmt_row("3. Target ICMP", tgt))
    if lan:
        print(fmt_row("4. Direct LAN Host", lan))
    srv_avg = app["serverMs"].get("avgMs")
    print(fmt_row("5. App /ping (warm)", app["rtt"], extra=f"  serverAvg={srv_avg}ms"))

    print(f"\nVerdict  : {verdict['primaryCategory']}")
    for f in verdict["findings"]:
        print(f"  - {f}")

    if out_path:
        print(f"\nFull JSON report saved to: {out_path}")
    print("Tip: Re-run with --json to print raw JSON directly to stdout.\n")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run local network diagnostics for Space Pirate's Arena.")
    parser.add_argument("--url", default=DEFAULT_URL, help=f"Target API base URL (default: {DEFAULT_URL})")
    parser.add_argument("--lan-host", default="", help="Optional Pi LAN IP/hostname to compare direct LAN vs Cloudflare")
    parser.add_argument("--samples", type=int, default=30, help="Number of samples per ICMP & HTTP series (default: 30)")
    parser.add_argument("--interval-ms", type=int, default=200, help="Interval between probes in ms (default: 200)")
    parser.add_argument("--skip-trace", action="store_true", help="Skip traceroute/tracepath step")
    parser.add_argument("--include-ip", action="store_true", help="Include unmasked local/public IP and Wi-Fi SSID in output")
    parser.add_argument("--json", action="store_true", dest="json_stdout", help="Print full JSON report to stdout only")
    parser.add_argument("--out", default="", help="Path to write JSON report (default: /tmp/spa_net_diag_<ts>.json)")
    args = parser.parse_args()

    target_url = args.url.rstrip("/")
    parsed = urllib.parse.urlparse(target_url)
    target_host = parsed.hostname or ""
    if not target_host:
        print(f"Invalid --url: {args.url}", file=sys.stderr)
        return 2

    samples = max(5, min(200, args.samples))
    interval_ms = max(50, min(5000, args.interval_ms))
    interval_sec = interval_ms / 1000.0

    def log(msg: str) -> None:
        if not args.json_stdout:
            print(f"[net-diag] {msg}", file=sys.stderr, flush=True)

    log("Inspecting local network interface & Wi-Fi link...")
    local_net = inspect_local_network(args.include_ip)

    log(f"Resolving DNS for {target_host}...")
    dns_info = probe_dns(target_host)

    icmp_results: Dict[str, Any] = {}
    gw_ip = local_net.get("gatewayIp")
    if gw_ip:
        log(f"Pinging router gateway {gw_ip} ({samples} samples)...")
        icmp_results["gateway"] = probe_icmp(gw_ip, samples, interval_sec)
    else:
        icmp_results["gateway"] = None

    log(f"Pinging Cloudflare 1.1.1.1 ({samples} samples)...")
    icmp_results["cloudflareDns"] = probe_icmp("1.1.1.1", samples, interval_sec)

    log(f"Pinging target host {target_host} ({samples} samples)...")
    icmp_results["targetHost"] = probe_icmp(target_host, samples, interval_sec)

    if args.lan_host.strip():
        lan_h = args.lan_host.strip()
        log(f"Pinging direct LAN host {lan_h} ({samples} samples)...")
        icmp_results["lanHost"] = probe_icmp(lan_h, samples, interval_sec)

    log("Probing Cloudflare edge trace (/cdn-cgi/trace)...")
    cf_trace = probe_cloudflare_trace(target_url, args.include_ip)

    log("Measuring cold DNS/TCP/TLS/TTFB breakdown via curl...")
    cold_http = probe_cold_curl(f"{target_url}/api/diagnostics/ping")

    log(f"Running {samples} keep-alive HTTP probes to /api/diagnostics/ping...")
    http_keepalive = probe_http_keepalive(target_url, samples, interval_ms)

    trace_res: Optional[Dict[str, Any]] = None
    if not args.skip_trace:
        log(f"Running short path trace to {target_host}...")
        trace_res = probe_path_trace(target_host)

    report: Dict[str, Any] = {
        "capturedAt": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        "targetUrl": target_url,
        "params": {"samples": samples, "intervalMs": interval_ms, "lanHost": args.lan_host.strip() or None},
        "localNetwork": local_net,
        "dns": dns_info,
        "cloudflareTrace": cf_trace,
        "coldHttp": cold_http,
        "icmp": icmp_results,
        "httpKeepAlive": http_keepalive,
        "pathTrace": trace_res,
    }
    report["verdict"] = build_verdict(report)

    out_path: Optional[str] = None
    if not args.json_stdout:
        ts_tag = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        out_path = args.out.strip() or f"/tmp/spa_net_diag_{ts_tag}.json"
        try:
            with open(out_path, "w", encoding="utf-8") as fh:
                json.dump(report, fh, indent=2)
        except Exception as exc:
            print(f"[net-diag] Warning: failed to write {out_path}: {exc}", file=sys.stderr)
            out_path = None
        print_summary(report, out_path)
    else:
        if args.out.strip():
            with open(args.out.strip(), "w", encoding="utf-8") as fh:
                json.dump(report, fh, indent=2)
        print(json.dumps(report, indent=2))

    return 0


if __name__ == "__main__":
    sys.exit(main())
