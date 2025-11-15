require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client, IntentsBitField, PermissionsBitField, EmbedBuilder } = require('discord.js');
const { createCaptchaChallenge, verifyCaptchaAnswer } = require('./util/captcha');
const { isBlacklisted, addToBlacklist } = require('./util/blacklist');
const { logGenEvent, hashUser } = require('./util/logger');

const ALLOWED_ROLE_NAME = 'GenAccess';
const ADMIN_ROLE_NAME = 'GenAdmin';
const COOLDOWN_MINUTES = 15;
const SPAM_REQUEST_THRESHOLD = 6;

const ACCOUNTS_DIR = path.join(__dirname, 'accounts');
const USED_DIR = path.join(__dirname, 'used');
const LOG_FILE = path.join(__dirname, 'logs/gen.log');
const BLACKLIST_FILE = path.join(__dirname, 'blacklist.txt');

// Anti-abuse tracking
const spamCounts = {};
const captchaPending = {};
const cooldowns = {};

const client = new Client({
    intents: [
        IntentsBitField.Flags.Guilds,
        IntentsBitField.Flags.GuildMessages,
        IntentsBitField.Flags.DirectMessages,
        IntentsBitField.Flags.GuildMembers,
        IntentsBitField.Flags.MessageContent,
    ],
    partials: ['CHANNEL']
});

function getAccountFile(type) {
    return path.join(ACCOUNTS_DIR, `${type}.txt`);
}
function getUsedFile(type) {
    return path.join(USED_DIR, `${type}.txt`);
}
function getAvailableTypes() {
    if (!fs.existsSync(ACCOUNTS_DIR)) return [];
    return fs.readdirSync(ACCOUNTS_DIR).filter(f => f.endsWith('.txt')).map(file => path.parse(file).name);
}
function getAccounts(type) {
    const file = getAccountFile(type);
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
}
function getUsedAccounts(type) {
    const file = getUsedFile(type);
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
}
function removeAccount(type, account) {
    let accounts = getAccounts(type);
    accounts = accounts.filter(a => a !== account);
    fs.writeFileSync(getAccountFile(type), accounts.join('\n'), 'utf8');
    fs.appendFileSync(getUsedFile(type), account + '\n', 'utf8');
}

function isOnCooldown(userId, type) {
    if (!cooldowns[userId]) return false;
    if (!cooldowns[userId][type]) return false;
    return (Date.now() - cooldowns[userId][type]) < COOLDOWN_MINUTES * 60 * 1000;
}
function setCooldown(userId, type) {
    if (!cooldowns[userId]) cooldowns[userId] = {};
    cooldowns[userId][type] = Date.now();
}

async function sendAccountDM(user, type, account) {
    const embed = new EmbedBuilder()
        .setTitle(`${type} Account`)
        .setDescription(`Your account:\n\`${account}\`\nPlease leave feedback if invalid.`)
        .setColor(0x00FF99)
        .setFooter({ text: "Account Gen Bot" })
        .setTimestamp();
    await user.send({ embeds: [embed] });
}

client.once('ready', () => {
    console.log(`Logged in as ${client.user.tag}`);
});

client.on('guildMemberAdd', async member => {
    if (member.user.bot) return;
    try {
        const embed = new EmbedBuilder()
            .setTitle("Welcome!")
            .setDescription("Welcome! Use `!help` for gen instructions and account types.")
            .setColor(0x4287f5)
            .setTimestamp();
        await member.send({ embeds: [embed] });
    } catch { }
});

setInterval(() => { Object.keys(spamCounts).forEach(u => spamCounts[u] = 0); }, 30000);

client.on('messageCreate', async message => {
    if (message.author.bot) return;

    // Spam/captcha system
    spamCounts[message.author.id] = (spamCounts[message.author.id] || 0) + 1;
    if (spamCounts[message.author.id] > SPAM_REQUEST_THRESHOLD) {
        if (!captchaPending[message.author.id]) {
            const challengeObj = createCaptchaChallenge();
            captchaPending[message.author.id] = { challenge: challengeObj, type: null };
            await message.author.send(`**Security Check:** Please solve this: ${challengeObj.question}`);
            await message.reply('Too many requests! Please solve the captcha in DM before continuing.');
        }
        return;
    }
    if (captchaPending[message.author.id] && message.channel.type === 1) {
        const userResponse = message.content.trim();
        if (verifyCaptchaAnswer(captchaPending[message.author.id].challenge, userResponse)) {
            delete captchaPending[message.author.id];
            await message.reply("✅ Captcha passed! You can use the generator again.");
            spamCounts[message.author.id] = 0;
        } else {
            await message.reply("❌ Incorrect answer, try again.");
        }
        return;
    }

    if (isBlacklisted(message.author.id)) {
        return message.reply("You are blacklisted from using this bot.");
    }

    const args = message.content.trim().split(/\s+/);
    const cmd = args.shift().toLowerCase();

    if (cmd === '!help') {
        const types = getAvailableTypes();
        const embed = new EmbedBuilder()
            .setTitle("Account Generator Help")
            .setDescription("Use `!gen <type>` for an account via DM.\nAccount types: " + types.map(t => `\`${t}\``).join(', ') + "\nCooldown: 15 min/type.\nAdmins: !stats, !addacc, !removeacc, !resetacc, !blacklist")
            .setColor(0x4287f5);
        return message.reply({ embeds: [embed] });
    }

    if (cmd === '!gen' && args.length === 1) {
        const type = args[0];
        const types = getAvailableTypes();
        const member = message.guild ? await message.guild.members.fetch(message.author.id) : null;
        if (!member || !member.roles.cache.some(r => r.name === ALLOWED_ROLE_NAME)) {
            return message.reply("You are not allowed to use this command.");
        }
        if (isOnCooldown(message.author.id, type)) {
            return message.reply("Please wait before requesting another account of this type.");
        }
        if (!types.includes(type)) {
            return message.reply(`Type does not exist. Use \`!help\` to see available types.`);
        }
        const accounts = getAccounts(type);
        if (accounts.length === 0) {
            return message.reply("No accounts left for this type.");
        }
        const account = accounts[0];
        removeAccount(type, account);
        setCooldown(message.author.id, type);
        logGenEvent(hashUser(message.author.id), type, account);

        try {
            await sendAccountDM(message.author, type, account);
            await message.reply("Check your DMs!");
        } catch {
            await message.reply("Couldn't DM you. Please open DMs and try again.");
        }
        return;
    }

    const member = message.guild ? await message.guild.members.fetch(message.author.id) : null;
    const isAdmin = member && member.roles.cache.some(r => r.name === ADMIN_ROLE_NAME);

    if (isAdmin && cmd === '!stats' && args.length === 1) {
        const type = args[0];
        const accounts = getAccounts(type);
        const used = getUsedAccounts(type);
        return message.reply(`${type}: ${accounts.length} available, ${used.length} dispensed.`);
    }
    if (isAdmin && cmd === '!addacc' && args.length === 2) {
        const [type, account] = args;
        fs.appendFileSync(getAccountFile(type), account + '\n', 'utf8');
        return message.reply(`Added to ${type}: ${account}`);
    }
    if (isAdmin && cmd === '!removeacc' && args.length === 2) {
        const [type, account] = args;
        let acs = getAccounts(type);
        if (!acs.includes(account)) return message.reply("Account not found.");
        acs = acs.filter(a => a !== account);
        fs.writeFileSync(getAccountFile(type), acs.join('\n'), 'utf8');
        return message.reply(`Removed from ${type}: ${account}`);
    }
    if (isAdmin && cmd === '!resetacc' && args.length === 1) {
        const type = args[0];
        fs.writeFileSync(getUsedFile(type), '', 'utf8');
        return message.reply(`Reset history for ${type}.`);
    }
    if (isAdmin && cmd === '!blacklist' && args.length === 1) {
        addToBlacklist(args[0]);
        return message.reply(`User ${args[0]} blacklisted.`);
    }
});

client.login(process.env.DISCORD_TOKEN);