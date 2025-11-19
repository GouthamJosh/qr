import express from 'express';
import fs from 'fs';
import pino from 'pino';
import { makeWASocket, useMultiFileAuthState, delay, makeCacheableSignalKeyStore, Browsers, jidNormalizedUser, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import pn from 'awesome-phonenumber';

const router = express.Router();

// Ensure the session directory exists and handle file removal with logging
function removeFile(FilePath) {
    try {
        if (!fs.existsSync(FilePath)) {
            console.log(`File path does not exist: ${FilePath}`);
            return false;
        }
        fs.rmSync(FilePath, { recursive: true, force: true });
        console.log(`Successfully removed: ${FilePath}`);
    } catch (e) {
        console.error('Error removing file:', e);
    }
}

router.get('/', async (req, res) => {
    let num = req.query.number;
    let dirs = './' + (num || `session`);

    console.log(`Starting pairing process for number: ${num}`);

    // Remove existing session if present
    await removeFile(dirs);

    // Clean the phone number - remove any non-digit characters
    num = num.replace(/[^0-9]/g, '');
    console.log(`Cleaned number: ${num}`);

    // Validate the phone number using awesome-phonenumber
    const phone = pn('+' + num);
    if (!phone.isValid()) {
        console.error(`Invalid phone number: ${num}`);
        if (!res.headersSent) {
            return res.status(400).send({ 
                code: 'Invalid phone number. Please enter your full international number (e.g., 15551234567 for US, 447911123456 for UK, 84987654321 for Vietnam, etc.) without + or spaces.' 
            });
        }
        return;
    }

    // Use the international number format (E.164, without '+')
    num = phone.getNumber('e164').replace('+', '');
    console.log(`Validated and formatted number: ${num}`);

    async function initiateSession() {
        const { state, saveCreds } = await useMultiFileAuthState(dirs);

        try {
            const { version, isLatest } = await fetchLatestBaileysVersion();
            console.log(`Using Baileys version: ${version}, isLatest: ${isLatest}`);

            let KnightBot = makeWASocket({
                version,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, pino({ level: "fatal" }).child({ level: "fatal" })),
                },
                printQRInTerminal: false,
                logger: pino({ level: "fatal" }).child({ level: "fatal" }),
                browser: Browsers.windows('Chrome'),
                markOnlineOnConnect: false,
                generateHighQualityLinkPreview: false,
                defaultQueryTimeoutMs: 60000,
                connectTimeoutMs: 60000,
                keepAliveIntervalMs: 30000,
                retryRequestDelayMs: 250,
                maxRetries: 5,
            });

            KnightBot.ev.on('connection.update', async (update) => {
                const { connection, lastDisconnect, isNewLogin, isOnline } = update;
                console.log(`Connection update: ${connection}, isNewLogin: ${isNewLogin}, isOnline: ${isOnline}`);

                if (connection === 'open') {
                    console.log("✅ Connected successfully!");
                    console.log("📱 Preparing to send session file to user...");

                    try {
                        // Wait a bit to ensure connection is stable
                        await delay(2000);

                        const sessionKnight = fs.readFileSync(dirs + '/creds.json');
                        console.log("📄 Session file read successfully");

                        // Send session file to user
                        const userJid = jidNormalizedUser(num + '@s.whatsapp.net');
                        await KnightBot.sendMessage(userJid, {
                            document: sessionKnight,
                            mimetype: 'application/json',
                            fileName: 'creds.json'
                        });
                        console.log("📄 Session file sent successfully to:", userJid);

                        // Send video thumbnail with caption
                        await KnightBot.sendMessage(userJid, {
                            image: { url: 'https://telegra.ph/file/23f226130bfdc3ef0baad.jpg' },
                            caption: `🎬 *KUTTUBot MD V2.0 Full Setup Guide!*\n\n🚀 Bug Fixes + New Commands + Fast AI Chat\n📺 Watch Now: https://youtu.be/-oz_u1iMgf8`
                        });
                        console.log("🎬 Video guide sent successfully");

                        // Send warning message with instructions for linking
                        await KnightBot.sendMessage(userJid, {
                            text: `⚠️ Do not share this file with anybody! ⚠️\n\n📋 **To link your device:**\n1. Download the 'creds.json' file from this message.\n2. Place it in your bot's session folder.\n3. Restart your bot to authenticate.\n\nIf linking fails, ensure WhatsApp allows file downloads and try again.\n\n┌┤✑  Thanks for using KUTTUBOT -MD\n│└────────────┈ ⳹        \n│©2025 Gᴏᴜᴛʜᴀᴍ Jᴏsʜ 么\n└─────────────────┈ ⳹\n\n`
                        });
                        console.log("⚠️ Warning and instructions sent successfully");

                        // Wait before cleanup to allow device processing
                        await delay(5000);
                        console.log("🧹 Cleaning up session...");
                        removeFile(dirs);
                        console.log("✅ Session cleaned up successfully");
                        console.log("🎉 Process completed successfully!");
                    } catch (error) {
                        console.error("❌ Error sending messages:", error);
                        // Still clean up session even if sending fails
                        removeFile(dirs);
                    }
                }

                if (isNewLogin) {
                    console.log("🔐 New login via pair code");
                }

                if (isOnline) {
                    console.log("📶 Client is online");
                }

                if (connection === 'close') {
                    const statusCode = lastDisconnect?.error?.output?.statusCode;
                    console.log(`Connection closed with status: ${statusCode}`);

                    if (statusCode === 401) {
                        console.log("❌ Logged out from WhatsApp. Need to generate new pair code.");
                    } else {
                        console.log("🔁 Connection closed — restarting...");
                        initiateSession();
                    }
                }
            });

            if (!KnightBot.authState.creds.registered) {
                console.log("Requesting pairing code...");
                await delay(3000); // Wait 3 seconds before requesting pairing code
                num = num.replace(/[^\d+]/g, '');
                if (num.startsWith('+')) num = num.substring(1);

                try {
                    let code = await KnightBot.requestPairingCode(num);
                    code = code?.match(/.{1,4}/g)?.join('-') || code;
                    console.log(`Pairing code generated: ${code} for number: ${num}`);
                    if (!res.headersSent) {
                        await res.send({ code });
                    }
                } catch (error) {
                    console.error('Error requesting pairing code:', error);
                    if (!res.headersSent) {
                        res.status(503).send({ code: 'Failed to get pairing code. Please check your phone number and try again.' });
                    }
                }
            }

            KnightBot.ev.on('creds.update', saveCreds);
        } catch (err) {
            console.error('Error initializing session:', err);
            if (!res.headersSent) {
                res.status(503).send({ code: 'Service Unavailable' });
            }
        }
    }

    await initiateSession();
});

// Global uncaught exception handler (enhanced with more logging)
process.on('uncaughtException', (err) => {
    let e = String(err);
    if (e.includes("conflict")) return;
    if (e.includes("not-authorized")) return;
    if (e.includes("Socket connection timeout")) return;
    if (e.includes("rate-overlimit")) return;
    if (e.includes("Connection Closed")) return;
    if (e.includes("Timed Out")) return;
    if (e.includes("Value not found")) return;
    if (e.includes("Stream Errored")) return;
    if (e.includes("Stream Errored (restart required)")) return;
    if (e.includes("statusCode: 515")) return;
    if (e.includes("statusCode: 503")) return;
    console.log('Caught exception: ', err);
});

export default router;
