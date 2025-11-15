# Replit Discord Account Generator Bot

A **secure, professional, anti-abuse Discord account generator bot**, ready to run on Replit (or any Node.js host).

## Features

- Per-type accounts (`accounts/Netflix.txt`, `accounts/Spotify.txt`, etc.)
- 15-minute cooldown per user/type
- Rate limit with captcha challenge on spam
- Auto-blacklist for repeated abuse
- All commands DM/response use Discord embeds
- Admin commands (`!stats`, `!addacc`, `!removeacc`, `!resetacc`, `!blacklist`)
- Privacy-protected logging (hashed user IDs)
- Welcome/help messages; easy to set up

## Folder Structure

```
discordbot/
├─ index.js
├─ util/
│    ├─ captcha.js
│    ├─ blacklist.js
│    └─ logger.js
├─ accounts/
│    ├─ Netflix.txt
│    ├─ Spotify.txt
├─ used/
│    ├─ .keep
├─ logs/
│    └─ gen.log
├─ blacklist.txt
├─ package.json
```

## Quick Start on Replit

1. **Import this repo on Replit (or clone and upload).**
2. **Add your Discord bot token in Replit Secrets as `DISCORD_TOKEN`.**
3. **Add account files to `accounts/` (e.g., `Netflix.txt`), one account per line.**
4. **Create Discord roles: `GenAccess` (users) and `GenAdmin` (admins).**
5. **Run your bot!**

## Commands

- `!help` — Shows available account types & info
- `!gen <type>` — Get an account by DM (if allowed)
- `!stats <type>` — [Admin] Shows stock/distributed count
- `!addacc <type> <account>` — [Admin] Adds an account line
- `!removeacc <type> <account>` — [Admin] Removes an account line
- `!resetacc <type>` — [Admin] Clears “used” log for type
- `!blacklist <userid>` — [Admin] Blacklists user from bot

## Anti-Abuse

- **Captcha challenge**: On spam requests, bot presents a math captcha via DM.
- **Auto-blacklist**: If captcha failed repeatedly, adds to blacklist.
- **Hashed user logging**: For privacy, logs user IDs as hashes.

## How account files work

- Each file in `accounts/` is a type, e.g., `Netflix.txt`
- Each line = one account (e.g. `email:password`)
- Used accounts are logged to `used/<type>.txt`

## Contact / Issues

- Questions or problems? [Open an issue](https://github.com/AhmedHeshamCode/discordbot/issues).