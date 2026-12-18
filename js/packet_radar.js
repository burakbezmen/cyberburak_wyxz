/**
 * LFL // VISUAL PACKET RADAR (v1.0)
 * Live HTML5 Canvas Network Topology & Flying Packet Visualizer
 * Reacts in real time to terminal commands (nmap, bettercap, ping, hping3, ffuf, sqlmap, etc.)
 */
(function (global) {
    'use strict';

    let canvas = null;
    let ctx = null;
    let animId = null;
    let packets = [];
    let discoveredPorts = [];
    let showLanHosts = false;
    let statusText = 'HAZIR // Terminalden nmap, ping, hping3 veya sudo bettercap çalıştırın';

    const NODES = {
        kali: { x: 0.16, y: 0.52, label: 'Sunny-Kali', ip: '192.168.1.105', color: '#34d399', r: 16, pulse: 0 },
        gw: { x: 0.48, y: 0.52, label: 'Gateway / FW', ip: '192.168.1.1', color: '#38bdf8', r: 14, pulse: 0 },
        target: { x: 0.82, y: 0.52, label: 'Target Server', ip: '10.10.1.5', color: '#f87171', r: 17, pulse: 0 },
        lan1: { x: 0.48, y: 0.20, label: 'Win11-Corp', ip: '192.168.1.42', color: '#fbbf24', r: 11, pulse: 0 },
        lan2: { x: 0.48, y: 0.84, label: 'iPhone-Pro', ip: '192.168.1.24', color: '#c084fc', r: 11, pulse: 0 }
    };

    function init() {
        canvas = document.getElementById('lfl-packet-radar-canvas');
        if (!canvas) return;
        ctx = canvas.getContext('2d');
        resize();
        window.addEventListener('resize', resize);
        if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
            new ResizeObserver(resize).observe(canvas.parentElement);
        }
        if (!animId) loop();
    }

    function resize() {
        if (!canvas) return;
        const rect = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : { width: 700 };
        canvas.width = Math.max(300, Math.floor(rect.width - 4));
        canvas.height = window.innerWidth <= 640 ? 185 : 210;
    }

    function spawnPacket(fromKey, toKey, color, label, delayMs) {
        setTimeout(() => {
            packets.push({
                from: fromKey,
                to: toKey,
                t: 0,
                speed: 0.025 + Math.random() * 0.015,
                color: color || '#38bdf8',
                label: label || ''
            });
        }, delayMs || 0);
    }

    function triggerFromCommand(rawCmd) {
        const lower = (rawCmd || '').toLowerCase().trim();
        const clean = lower.replace(/^sudo\s+/, '');
        const bin = clean.split(/\s+/)[0] || '';
        const statusEl = document.getElementById('lfl-radar-status');

        if (bin === 'nmap' || bin === 'masscan' || bin === 'rustscan') {
            discoveredPorts = lower.includes('1099') ? ['1099'] : ['21', '22', '80', '445', '1099', '3306'];
            statusText = `🔍 PORT TARAMASI (${bin}) -> 10.10.1.5 üzerinde ${discoveredPorts.join(', ')} portları açık!`;
            for (let i = 0; i < 8; i++) {
                spawnPacket('kali', 'gw', '#38bdf8', 'SYN', i * 90);
                spawnPacket('gw', 'target', '#38bdf8', ':' + discoveredPorts[i % discoveredPorts.length], i * 90 + 180);
                spawnPacket('target', 'kali', '#34d399', 'SYN-ACK', i * 90 + 380);
            }
        } else if (bin === 'msfconsole' || bin === 'exploit' || bin === 'run' || bin === 'sysinfo' || bin === 'shell' || lower.includes('java_rmi')) {
            if (!discoveredPorts.includes('1099')) discoveredPorts = ['1099', '22', '80', '445'];
            statusText = '⚡ METASPLOIT LAB -> 10.10.1.5:1099 (Java RMI) Meterpreter oturum trafiği aktif!';
            for (let i = 0; i < 8; i++) {
                spawnPacket('kali', 'gw', '#f87171', 'RMI:1099', i * 95);
                spawnPacket('gw', 'target', '#fbbf24', 'STAGE', i * 95 + 170);
                spawnPacket('target', 'kali', '#34d399', 'METERPRETER', i * 95 + 340);
            }
        } else if (bin === 'ip' || bin === 'route' || bin === 'arp') {
            showLanHosts = true;
            statusText = '🧭 AĞ TOPOLOJİSİ (LAN / Switch / Router) -> Gateway 192.168.1.1 üzerinden 10.10.1.0/24 ağına rota doğrulandı';
            for (let i = 0; i < 4; i++) {
                spawnPacket('kali', 'gw', '#38bdf8', 'ARP/ROUTE', i * 140);
                spawnPacket('gw', 'kali', '#34d399', 'MAC/GW', i * 140 + 200);
            }
        } else if (bin === 'bettercap' || bin === 'arpspoof' || bin === 'ettercap' || bin === 'responder' || lower.includes('net.sniff') || lower.includes('arp.spoof')) {
            showLanHosts = true;
            statusText = '⚔️ MITM / ARP POISONING -> LAN cihazları 192.168.1.105 üzerinden yönlendiriliyor!';
            for (let i = 0; i < 7; i++) {
                spawnPacket('lan1', 'kali', '#f43f5e', 'ARP/HTTP', i * 110);
                spawnPacket('lan2', 'kali', '#c084fc', 'CRED', i * 110 + 140);
                spawnPacket('kali', 'gw', '#fbbf24', 'MITM', i * 110 + 260);
            }
        } else if (bin === 'hping3') {
            statusText = '💥 SYN FLOOD / RAW PACKET -> 10.10.1.5 hedefine yüksek hızlı paket akışı!';
            for (let i = 0; i < 14; i++) {
                spawnPacket('kali', 'gw', '#f87171', 'SYN', i * 55);
                spawnPacket('gw', 'target', '#f87171', 'FLOOD', i * 55 + 120);
            }
        } else if (bin === 'ping' || bin === 'nping' || bin === 'fping') {
            statusText = '📡 ICMP ECHO -> 10.10.1.5 canlılık testi (RTT ~4ms)';
            for (let i = 0; i < 4; i++) {
                spawnPacket('kali', 'target', '#34d399', 'ICMP', i * 180);
                spawnPacket('target', 'kali', '#34d399', 'REPLY', i * 180 + 260);
            }
        } else if (bin === 'ffuf' || bin === 'gobuster' || bin === 'sqlmap' || bin === 'nikto' || bin === 'curl' || bin === 'dalfox') {
            statusText = `🌐 WEB TESTİ (${bin}) -> http://10.10.1.5/ HTTP istekleri analiz ediliyor`;
            for (let i = 0; i < 7; i++) {
                spawnPacket('kali', 'target', '#fbbf24', 'HTTP', i * 100);
                spawnPacket('target', 'kali', '#38bdf8', '200 OK', i * 100 + 220);
            }
        } else if (bin === 'tshark' || bin === 'tcpdump') {
            showLanHosts = true;
            statusText = `🦈 PACKET SNIFFER (${bin}) -> Ağ arayüzü eth0 canlı dinleniyor`;
            for (let i = 0; i < 6; i++) {
                spawnPacket('gw', 'kali', '#7dd3fc', 'PCAP', i * 120);
            }
        }

        if (statusEl) statusEl.textContent = statusText;
    }

    function drawNode(n, x, y) {
        if (n.pulse > 0) n.pulse = Math.max(0, n.pulse - 0.04);
        ctx.save();
        if (n.pulse > 0) {
            ctx.beginPath();
            ctx.arc(x, y, n.r + 12 * n.pulse, 0, Math.PI * 2);
            ctx.strokeStyle = n.color;
            ctx.globalAlpha = n.pulse * 0.6;
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x, y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(8, 13, 28, 0.95)';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = n.color;
        ctx.shadowColor = n.color;
        ctx.shadowBlur = 12;
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, x, y + n.r + 14);
        ctx.fillStyle = n.color;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillText(n.ip, x, y + n.r + 26);
        ctx.restore();
    }

    function loop() {
        if (canvas && ctx) {
            const w = canvas.width, h = canvas.height;
            ctx.clearRect(0, 0, w, h);

            // Subtle cyber grid
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
            ctx.lineWidth = 1;
            for (let gx = 0; gx < w; gx += 32) {
                ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
            }
            for (let gy = 0; gy < h; gy += 32) {
                ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
            }

            const pos = {};
            Object.keys(NODES).forEach(k => {
                pos[k] = { x: NODES[k].x * w, y: NODES[k].y * h };
            });

            // Connection lines
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(pos.kali.x, pos.kali.y);
            ctx.lineTo(pos.gw.x, pos.gw.y);
            ctx.lineTo(pos.target.x, pos.target.y);
            if (showLanHosts) {
                ctx.moveTo(pos.gw.x, pos.gw.y); ctx.lineTo(pos.lan1.x, pos.lan1.y);
                ctx.moveTo(pos.gw.x, pos.gw.y); ctx.lineTo(pos.lan2.x, pos.lan2.y);
            }
            ctx.stroke();
            ctx.setLineDash([]);

            // Discovered port satellites around Target
            if (discoveredPorts.length > 0) {
                const tx = pos.target.x, ty = pos.target.y;
                discoveredPorts.forEach((p, idx) => {
                    const ang = -1.1 + idx * 0.55;
                    const px = tx + Math.cos(ang) * 42;
                    const py = ty + Math.sin(ang) * 42;
                    ctx.beginPath();
                    ctx.moveTo(tx, ty); ctx.lineTo(px, py);
                    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(px, py, 9, 0, Math.PI * 2);
                    ctx.fillStyle = '#064e3b';
                    ctx.fill();
                    ctx.strokeStyle = '#34d399';
                    ctx.stroke();
                    ctx.fillStyle = '#ecfdf5';
                    ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(p, px, py + 3);
                });
            }

            // Draw nodes
            drawNode(NODES.kali, pos.kali.x, pos.kali.y);
            drawNode(NODES.gw, pos.gw.x, pos.gw.y);
            drawNode(NODES.target, pos.target.x, pos.target.y);
            if (showLanHosts) {
                drawNode(NODES.lan1, pos.lan1.x, pos.lan1.y);
                drawNode(NODES.lan2, pos.lan2.x, pos.lan2.y);
            }

            // Update & draw flying packets
            for (let i = packets.length - 1; i >= 0; i--) {
                const p = packets[i];
                p.t += p.speed;
                if (p.t >= 1) {
                    if (NODES[p.to]) NODES[p.to].pulse = 1;
                    packets.splice(i, 1);
                    continue;
                }
                const a = pos[p.from], b = pos[p.to];
                if (!a || !b) continue;
                const px = a.x + (b.x - a.x) * p.t;
                const py = a.y + (b.y - a.y) * p.t;
                ctx.save();
                ctx.beginPath();
                ctx.arc(px, py, 4.5, 0, Math.PI * 2);
                ctx.fillStyle = p.color;
                ctx.shadowColor = p.color;
                ctx.shadowBlur = 10;
                ctx.fill();
                if (p.label) {
                    ctx.shadowBlur = 0;
                    ctx.fillStyle = p.color;
                    ctx.font = 'bold 9px "JetBrains Mono", monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(p.label, px, py - 8);
                }
                ctx.restore();
            }
        }
        animId = requestAnimationFrame(loop);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        setTimeout(init, 100);
    }

    global.LflPacketRadar = { triggerFromCommand, resize };
})(window);
