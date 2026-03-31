import { getContext } from '../../../extensions.js';
import { setExtensionPrompt, extension_prompt_roles, extension_prompt_types } from '../../../../script.js';

const MODULE_NAME = 'YablokiTale v2.0';
const YABLO_DEBUG = true;

function log(...msg) {
    if (YABLO_DEBUG) console.log(`[${MODULE_NAME}]`, ...msg);
}

// ---- Game State ----
let gameState = 'EXPLORE'; // EXPLORE, DIALOGUE, LOOK
let player = { x: 250, y: 250, size: 30, speed: 5, color: '#ff0000' };
let levelBounds = { width: 500, height: 500 };
let objects = []; 
let npcs = [];
let backgroundImage = null;
let keys = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };
let isGameHovered = false;
let canvas, ctx;

// ---- Prompts Dictionary ----
let PRM_GENERATION = "";
let PRM_SPRITES = "";
let PRM_INTERACT = "";

async function loadPrompts() {
    try {
        const basePath = '/scripts/extensions/third-party/yablokitale/prompts/';
        const [gen, spr, inter] = await Promise.all([
            fetch(basePath + 'prompt_generation.md').then(r => r.text()),
            fetch(basePath + 'prompt_sprites.md').then(r => r.text()),
            fetch(basePath + 'prompt_interact.md').then(r => r.text())
        ]);
        PRM_GENERATION = gen;
        PRM_SPRITES = spr;
        PRM_INTERACT = inter;
        log("External Prompts successfully loaded.");
    } catch (e) {
        log("Failed to load prompts text files:", e);
    }
}

function updateRPGPromptForState(state, contextObjName = "") {
    let promptText = "";
    if (state === 'EXPLORE') promptText = PRM_GENERATION;
    else if (state === 'SPRITES') promptText = PRM_SPRITES;
    else if (state === 'LOOK') promptText = PRM_INTERACT + `\nCurrently investigating: ${contextObjName}`;
    
    setExtensionPrompt('yablokitale', promptText, extension_prompt_types.IN_PROMPT, 0, false, extension_prompt_roles.SYSTEM);
    log("Injected Context Prompt:", state);
}

// ---- UI Setup ----
function initUI() {
    log("Initializing V2 UI layout to Body Overlay");
    if (document.getElementById('yablokitale-container')) return;
    
    const yabloContainer = document.createElement('div');
    yabloContainer.id = 'yablokitale-container';
    yabloContainer.innerHTML = `
        <div id="yablokitale-close" style="position: absolute; top: 10px; right: 10px; background: red; color: white; padding: 5px 10px; cursor: pointer; font-family: sans-serif; font-size: 14px; font-weight: bold; border-radius: 4px; z-index: 99999;">CLOSE GAME</div>
        <canvas id="yablokitale-canvas" width="800" height="800"></canvas>
        <div id="yablokitale-dialog-box">
            <div id="yablokitale-dialog-text">SYSTEM: Welcome to YablokiTale v2.1!<br><br>The API is waiting. Write any message in the chat to begin rendering the room.<br><br>(Arrows move. Enter interacts)</div>
        </div>
    `;
    
    document.body.appendChild(yabloContainer);
    
    // Create the OPEN GAME button (hidden initially, shown when game is closed)
    const openBtn = document.createElement('div');
    openBtn.id = 'yablokitale-open-btn';
    openBtn.textContent = '▶ OPEN GAME';
    openBtn.style.display = 'none';
    document.body.appendChild(openBtn);

    // CLOSE handler
    document.getElementById('yablokitale-close').addEventListener('click', () => {
        document.body.classList.remove('yablokitale-active');
        yabloContainer.style.display = 'none';
        window._yablokiLoopActive = false;
        openBtn.style.display = 'block';
        log("Game closed by user.");
    });
    
    // OPEN handler
    openBtn.addEventListener('click', () => {
        document.body.classList.add('yablokitale-active');
        yabloContainer.style.display = '';
        window._yablokiLoopActive = true;
        startEngine();
        openBtn.style.display = 'none';
        log("Game reopened by user.");
    });
    
    // Activate the split layout
    document.body.classList.add('yablokitale-active');
    

    yabloContainer.addEventListener('mouseenter', () => isGameHovered = true);
    yabloContainer.addEventListener('mouseleave', () => { isGameHovered = false; keys = {}; });

    canvas = document.getElementById('yablokitale-canvas');
    ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    levelBounds.width = 800;
    levelBounds.height = 800;

    objects.push({ id: 'dummy', type: 'npc', name: 'Strange Dummy', x: 400, y: 300, width: 40, height: 40 });
    objects.push({ id: 'chest', type: 'obj', name: 'Wooden Chest', x: 100, y: 100, width: 40, height: 40 });

    window._yablokiLoopActive = true;
    startEngine();
    setupInput();
    setupChatObserver();
    
    updateRPGPromptForState('EXPLORE');
}

// ---- Engine Loop ----
function startEngine() {
    function loop() {
        if (!window._yablokiLoopActive) return;
        update();
        draw();
        requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
}

function update() {
    if (gameState !== 'EXPLORE') return;
    let dx = 0;
    let dy = 0;
    if (keys.ArrowUp) dy -= player.speed;
    if (keys.ArrowDown) dy += player.speed;
    if (keys.ArrowLeft) dx -= player.speed;
    if (keys.ArrowRight) dx += player.speed;

    player.x += dx;
    player.y += dy;

    if (player.x < 0) player.x = 0;
    if (player.y < 0) player.y = 0;
    if (player.x > levelBounds.width - player.size) player.x = levelBounds.width - player.size;
    if (player.y > levelBounds.height - player.size) player.y = levelBounds.height - player.size;
}

function draw() {
    ctx.fillStyle = '#0a0a0c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.strokeStyle = '#1e1e24';
    ctx.lineWidth = 2;
    for (let x=0; x<canvas.width; x+=50) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y=0; y<canvas.height; y+=50) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    if (backgroundImage && backgroundImage.complete) {
        ctx.drawImage(backgroundImage, 0, 0, canvas.width, canvas.height);
    }

    for (const obj of objects) {
        if (obj.imgElement && obj.imgElement.complete) {
            ctx.drawImage(obj.imgElement, obj.x, obj.y, obj.width, obj.height);
        } else {
            ctx.fillStyle = obj.type === 'npc' ? '#4CAF50' : '#795548';
            ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
            ctx.fillStyle = "rgba(255,255,255,0.2)";
            ctx.fillRect(obj.x, obj.y, obj.width, 4);
            ctx.fillStyle = "#fff";
            ctx.font = "10px sans-serif";
            ctx.fillText(obj.name.substring(0,6), obj.x, obj.y - 5);
        }
    }

    if (player.imgElement && player.imgElement.complete) {
        ctx.drawImage(player.imgElement, player.x, player.y, player.size, player.size);
    } else {
        ctx.fillStyle = player.color;
        ctx.fillRect(player.x, player.y, player.size, player.size);
        ctx.fillStyle = "rgba(255,255,255,0.4)";
        ctx.fillRect(player.x, player.y, player.size, 4);
        ctx.fillStyle = "#fff";
        ctx.font = "10px sans-serif";
        ctx.fillText("YOU", player.x, player.y - 5);
    }
}

// ---- Input Overrides ----
function setupInput() {
    window.addEventListener('keydown', (e) => {
        if (isGameHovered && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
            keys[e.code] = true;
            e.preventDefault();
            e.stopImmediatePropagation();
        }
        if (isGameHovered && (e.code === 'KeyZ' || e.code === 'Enter')) {
            interact();
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }, true);

    window.addEventListener('keyup', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
            keys[e.code] = false;
        }
    }, true);
}

function interact() {
    if (gameState !== 'EXPLORE') {
        if (typewriterInterval) {
            clearInterval(typewriterInterval);
            typewriterInterval = null;
        }
        document.getElementById('yablokitale-dialog-box').style.display = 'none';
        gameState = 'EXPLORE';
        log("Dismissed Dialog. Switched back to EXPLORE state.");
        updateRPGPromptForState('EXPLORE');
        return;
    }

    let px = player.x + player.size/2;
    let py = player.y + player.size/2;
    let closest = null;
    let minDist = 70;

    for (const obj of objects) {
        let ox = obj.x + obj.width/2;
        let oy = obj.y + obj.height/2;
        let dist = Math.hypot(px - ox, py - oy);
        if (dist < minDist) {
            minDist = dist;
            closest = obj;
        }
    }

    if (closest) {
        log("Interacting with", closest.name);
        gameState = 'LOOK';
        updateRPGPromptForState('LOOK', closest.name);
        sendActionToAI(`*The player walks up to [${closest.name}] and inspects it carefully.*`);
        showDialogBox(`* (Inspecting ${closest.name}... Waiting for API response...)`);
    } else {
        gameState = 'LOOK';
        showDialogBox("* There's nothing here but empty space.\n* But you feel a presence waiting for you to type in the chat.");
    }
}

function sendActionToAI(text) {
    const context = getContext();
    if (context && context.executeSlashCommandsWithOptions) {
        log("Sending action via Slash Commands API...");
        context.executeSlashCommandsWithOptions("/sys " + text + "\n/trigger");
    } else {
        log("Error: execution context API missing.");
    }
}

// ---- Parsers ----
function setupChatObserver() {
    const chatElement = document.getElementById('chat');
    if (!chatElement) return;

    const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE && node.classList && node.classList.contains('mes')) {
                    parseNewMessage(node);
                }
            }
            if (m.type === 'attributes' && m.attributeName === 'src') {
                const target = m.target;
                if (target.tagName === 'IMG' && target.hasAttribute('data-iig-instruction')) {
                    if (target.src && target.src.indexOf('[IMG:GEN]') === -1) {
                        handleSillyImageGenerated(target);
                    }
                }
            }
        }
    });

    observer.observe(chatElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
}

function parseNewMessage(mesNode) {
    const textNode = mesNode.querySelector('.mes_text');
    if (!textNode) return;
    const text = textNode.innerText || textNode.textContent;
    const match = text.match(/```(?:json|rpgdata)?\s*(\{[\s\S]*?\})\s*```/i);
    if (match) {
        try {
            const data = JSON.parse(match[1]);
            applyRPGData(data);
            const preBlocks = textNode.querySelectorAll('pre');
            preBlocks.forEach(p => {
                if (p.innerText.includes(match[1])) p.style.display = 'none';
            });
        } catch (e) { log("Error parsing RPG JSON", e); }
    }
}

function applyRPGData(data) {
    if (data.objects && Array.isArray(data.objects)) {
        for (const newObj of data.objects) {
            const existing = objects.find(o => o.id === newObj.id);
            if (existing) {
                existing.x = newObj.x ?? existing.x;
                existing.y = newObj.y ?? existing.y;
                existing.name = newObj.name ?? existing.name;
            } else {
                objects.push({
                    id: newObj.id, type: newObj.type || 'obj', name: newObj.name || newObj.id,
                    x: newObj.x || 0, y: newObj.y || 0, width: 40, height: 40
                });
            }
        }
    }
    if (data.dialogue) showDialogBox(data.dialogue);
}

function handleSillyImageGenerated(imgNode) {
    const imgId = imgNode.id || imgNode.getAttribute('data-rpg-id');
    if (imgId === 'yablokitale-bg') {
        const bg = new Image();
        bg.onload = () => { backgroundImage = bg; };
        bg.src = imgNode.src;
    } else if (imgId === 'yablokitale-player') {
        const spr = new Image();
        spr.onload = () => { player.imgElement = spr; };
        spr.src = imgNode.src;
    } else {
        const obj = objects.find(o => o.id === imgId || 'yablokitale-' + o.id === imgId);
        if (obj) {
            const spr = new Image();
            spr.onload = () => { obj.imgElement = spr; };
            spr.src = imgNode.src;
        }
    }
}

let typewriterInterval = null;
function showDialogBox(text) {
    const box = document.getElementById('yablokitale-dialog-box');
    const textDiv = document.getElementById('yablokitale-dialog-text');
    if (box && textDiv) {
        box.style.display = 'block';
        textDiv.innerHTML = "";
        if (typewriterInterval) clearInterval(typewriterInterval);
        let index = 0;
        typewriterInterval = setInterval(() => {
            if (index < text.length) {
                let char = text.charAt(index);
                if (char === '\\n') textDiv.innerHTML += '<br>';
                else textDiv.innerHTML += char;
                textDiv.scrollTop = textDiv.scrollHeight;
                index++;
            } else {
                clearInterval(typewriterInterval);
                typewriterInterval = null;
            }
        }, 30);
    }
}

jQuery(document).ready(async function() {
    log("Booting up...");
    await loadPrompts();
    setTimeout(initUI, 1000);
});
