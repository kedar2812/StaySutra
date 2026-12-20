#!/usr/bin/env bash
#
# Server-side defences: automatic bans, kernel settings, unattended patching.
# Run as root after cloning, and again whenever this folder changes. Safe to repeat.
#
#   /opt/staysutra/scripts/security/harden.sh
#
#   fail2ban-client status                       which jails are on
#   fail2ban-client status staysutra-scan        who is banned
#   fail2ban-client unban 1.2.3.4                let someone back in
#
set -Eeuo pipefail
cd "$(dirname "$0")"

install -d -m 750 /var/log/caddy
touch /var/log/caddy/access.log && chmod 600 /var/log/caddy/access.log

# Every filter anchors on Caddy's own field order. Anything a visitor sends is
# JSON-escaped and comes later in the line, so nobody can get someone else banned.
REQ='^.*?"msg":"handled request","request":\{"remote_ip":"<HOST>","remote_port":"\d+","client_ip":"[^"]+","proto":"[^"]+"'
DATE='"ts":{EPOCH}'

cat > /etc/fail2ban/filter.d/staysutra-scan.conf <<CONF
[Definition]
datepattern = $DATE
failregex = $REQ,"method":"[A-Z]+","host":"[^"]*","uri":"[^"]*(?i:\.(?:php\d?|phtml|aspx?|jspx?|cgi|sql|bak|env)(?:[/?"]|$)|/\.(?:env|git|svn|aws|ssh|htpasswd)|/wp-(?:admin|login|content|includes)|/xmlrpc|/phpmyadmin|/cgi-bin|/vendor/phpunit|/actuator|/boaform|/_ignition)
CONF

# A refused sign-in answers 200 with the form again; a good one redirects.
cat > /etc/fail2ban/filter.d/staysutra-login.conf <<CONF
[Definition]
datepattern = $DATE
failregex = $REQ,"method":"POST","host":"admin\.[^"]*","uri":"/login[^"]*".*"status":(?:200|4\d\d),
CONF

# Form endpoints refusing the same address again and again.
cat > /etc/fail2ban/filter.d/staysutra-abuse.conf <<CONF
[Definition]
datepattern = $DATE
failregex = $REQ,"method":"[A-Z]+".*"status":(?:405|413|429),
CONF

cat > /etc/fail2ban/filter.d/staysutra-flood.conf <<CONF
[Definition]
datepattern = $DATE
failregex = $REQ
CONF

# Docker publishes the web ports, so bans go in the chain Docker consults first.
cat > /etc/fail2ban/jail.d/staysutra.conf <<CONF
[DEFAULT]
ignoreip = 127.0.0.1/8 ::1 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 $(hostname -I | tr ' ' '\n' | grep -E '^[0-9.]+$' | tr '\n' ' ')
bantime.increment = true
bantime.maxtime = 4w

[sshd]
enabled = true
mode = aggressive
maxretry = 4
findtime = 10m
bantime = 1d

[staysutra-scan]
enabled = true
backend = polling
logpath = /var/log/caddy/access.log
maxretry = 3
findtime = 10m
bantime = 1d
banaction = iptables-multiport
action = %(banaction)s[name=scan, port="80,443", protocol=tcp, chain=DOCKER-USER]

[staysutra-login]
enabled = true
backend = polling
logpath = /var/log/caddy/access.log
maxretry = 20
findtime = 30m
bantime = 1h
banaction = iptables-multiport
action = %(banaction)s[name=login, port="80,443", protocol=tcp, chain=DOCKER-USER]

[staysutra-abuse]
enabled = true
backend = polling
logpath = /var/log/caddy/access.log
maxretry = 40
findtime = 10m
bantime = 1h
banaction = iptables-multiport
action = %(banaction)s[name=abuse, port="80,443", protocol=tcp, chain=DOCKER-USER]

# High on purpose: on Indian mobile networks hundreds of real people can share
# one address, and one page is dozens of requests.
[staysutra-flood]
enabled = true
backend = polling
logpath = /var/log/caddy/access.log
maxretry = 3000
findtime = 60
bantime = 15m
banaction = iptables-multiport
action = %(banaction)s[name=flood, port="80,443", protocol=tcp, chain=DOCKER-USER]
CONF

cat > /etc/sysctl.d/60-staysutra.conf <<'CONF'
net.ipv4.tcp_syncookies = 1
net.ipv4.tcp_max_syn_backlog = 4096
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
kernel.dmesg_restrict = 1
kernel.kptr_restrict = 2
kernel.unprivileged_bpf_disabled = 1
kernel.yama.ptrace_scope = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
CONF
sysctl --system >/dev/null

cat > /etc/ssh/sshd_config.d/00-staysutra.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PermitEmptyPasswords no
AllowUsers root deploy
MaxAuthTries 3
MaxSessions 5
LoginGraceTime 20
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
CONF
sshd -t && systemctl reload ssh

# Security patches install themselves. A kernel patch needs a restart, done in
# the quietest hour; the site is back within a minute or two.
cat > /etc/apt/apt.conf.d/52staysutra <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
CONF

# Secrets and backups are for the deploy user and nobody else.
chmod 600 /opt/staysutra/.env
chmod 700 /var/staysutra/backups

systemctl restart fail2ban
sleep 2
fail2ban-client status
