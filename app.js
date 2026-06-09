/**
 * AM & FM Modulation Learning Simulator - Core Engine
 * Implements physics equations, real-time rendering, Bessel spectrum solver,
 * interactive formula highlighting, and coordinate calculations.
 */

// ==========================================================================
// SIMULATION STATE
// ==========================================================================
const state = {
    mode: 'AM',            // 'AM' or 'FM'
    Ac: 2.5,               // Carrier Amplitude (V)
    fc: 400,               // Carrier Frequency (Hz)
    Am: 2.0,               // Message Amplitude (V)
    fm: 30,                // Message Frequency (Hz)
    df: 75,                // Frequency Deviation (Hz, FM only)
    noise: 0.0,            // Additive white Gaussian noise standard deviation
    zoomX: 1.0,            // Time base scale
    zoomY: 1.0,            // Amplitude gain scale
    speed: 1.0,            // Animation playback speed coefficient
    isPlaying: true,       // Play/Pause flag
    time: 0.0,             // Current simulation timeline coordinate
    hoveredTerm: null,     // Variable name currently hovered in formulas
    mouse: {
        message: { x: null, y: null, active: false },
        carrier: { x: null, y: null, active: false },
        modulated: { x: null, y: null, active: false }
    }
};

// ==========================================================================
// DOM ELEMENTS REFERENCE
// ==========================================================================
const el = {
    // Mode Buttons
    btnAM: document.getElementById('btnAM'),
    btnFM: document.getElementById('btnFM'),
    btnReset: document.getElementById('btnReset'),
    btnPlayPause: document.getElementById('btnPlayPause'),
    iconPlay: document.getElementById('iconPlay'),
    iconPause: document.getElementById('iconPause'),
    txtPlayPause: document.getElementById('txtPlayPause'),

    // Sliders
    sldAc: document.getElementById('sldAc'),
    sldfc: document.getElementById('sldfc'),
    sldAm: document.getElementById('sldAm'),
    sldfm: document.getElementById('sldfm'),
    slddf: document.getElementById('slddf'),
    sldmu: document.getElementById('sldmu'),
    sldNoise: document.getElementById('sldNoise'),
    sldZoomX: document.getElementById('sldZoomX'),
    sldZoomY: document.getElementById('sldZoomY'),
    sldSpeed: document.getElementById('sldSpeed'),

    // Sliders Readout Badges
    valAc: document.getElementById('valAc'),
    valfc: document.getElementById('valfc'),
    valAm: document.getElementById('valAm'),
    valfm: document.getElementById('valfm'),
    valdf: document.getElementById('valdf'),
    valmu: document.getElementById('valmu'),
    valNoise: document.getElementById('valNoise'),
    valZoomX: document.getElementById('valZoomX'),
    valZoomY: document.getElementById('valZoomY'),
    valSpeed: document.getElementById('valSpeed'),

    // Control groups wrapper
    wrapperDev: document.getElementById('wrapperDev'),
    wrapperMu: document.getElementById('wrapperMu'),

    // Waveform readouts & labels
    readoutMessage: document.getElementById('readoutMessage'),
    readoutCarrier: document.getElementById('readoutCarrier'),
    readoutModulated: document.getElementById('readoutModulated'),
    legendEnvelope: document.getElementById('legendEnvelope'),
    modulatedMaxY: document.getElementById('modulatedMaxY'),
    modulatedMinY: document.getElementById('modulatedMinY'),

    // Calculations
    lblModIndex: document.getElementById('lblModIndex'),
    calcModIndex: document.getElementById('calcModIndex'),
    calcBandwidth: document.getElementById('calcBandwidth'),
    calcCarrierPower: document.getElementById('calcCarrierPower'),
    calcTotalPower: document.getElementById('calcTotalPower'),
    calcEfficiency: document.getElementById('calcEfficiency'),
    boxEfficiency: document.getElementById('boxEfficiency'),
    efficiencyProgress: document.getElementById('efficiencyProgress'),
    calcSidebandPower: document.getElementById('calcSidebandPower'),
    lblSidebandFreqs: document.getElementById('lblSidebandFreqs'),
    calcSidebandFreqs: document.getElementById('calcSidebandFreqs'),

    // Formulas
    formulaAM: document.getElementById('formulaAM'),
    formulaFM: document.getElementById('formulaFM'),
    noiseTheoryText: document.getElementById('noiseTheoryText'),

    // Canvases
    cnvMessage: document.getElementById('cnvMessage'),
    cnvCarrier: document.getElementById('cnvCarrier'),
    cnvModulated: document.getElementById('cnvModulated'),
    cnvSpectrum: document.getElementById('cnvSpectrum')
};

// ==========================================================================
// MATHEMATICS HELPER MODULE
// ==========================================================================

/**
 * Box-Muller transform for generating zero-mean white Gaussian noise.
 */
function getGaussianNoise() {
    let u1 = 0, u2 = 0;
    // Avoid 0 to prevent log(0)
    while (u1 === 0) u1 = Math.random();
    while (u2 === 0) u2 = Math.random();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Numerical Integration of Bessel Function of the First Kind: Jn(x)
 * Jn(x) = (1/pi) * integral_0^pi cos(n*theta - x*sin(theta)) d_theta
 * Uses Trapezoidal integration. Extremely stable for all values of n and x.
 */
function besselJ(n, x) {
    if (x === 0) return n === 0 ? 1.0 : 0.0;
    let sum = 0;
    const steps = 60;
    const dTheta = Math.PI / steps;
    for (let i = 0; i <= steps; i++) {
        let theta = i * dTheta;
        let term = Math.cos(n * theta - x * Math.sin(theta));
        let weight = (i === 0 || i === steps) ? 0.5 : 1.0;
        sum += term * weight;
    }
    return (sum * dTheta) / Math.PI;
}

// ==========================================================================
// PHYSICAL ENGINE CALCULATIONS
// ==========================================================================

function getModulationIndex() {
    if (state.mode === 'AM') {
        return state.Am / state.Ac;
    } else {
        return state.df / state.fm;
    }
}

function getBandwidth() {
    if (state.mode === 'AM') {
        return 2 * state.fm;
    } else {
        // Carson's Rule: B = 2 * (df + fm)
        return 2 * (state.df + state.fm);
    }
}

function getCarrierPower() {
    // Pc = Ac^2 / 2 (assuming 1 Ohm load)
    return (state.Ac * state.Ac) / 2;
}

function getTotalPower() {
    const Pc = getCarrierPower();
    if (state.mode === 'AM') {
        const mu = getModulationIndex();
        return Pc * (1 + (mu * mu) / 2);
    } else {
        // FM total power is constant and equals carrier power
        return Pc;
    }
}

function getEfficiency() {
    if (state.mode === 'AM') {
        const mu = getModulationIndex();
        return (mu * mu) / (2 + mu * mu);
    }
    return 0; // Not applicable for FM
}

// ==========================================================================
// SYNCHRONIZATION & EVENT HANDLING
// ==========================================================================

function updateCalculationReadouts() {
    const modIndex = getModulationIndex();
    const bandwidth = getBandwidth();
    const Pc = getCarrierPower();
    const Pt = getTotalPower();

    let Psb = 0;
    let sidebandFreqsText = '';

    if (state.mode === 'AM') {
        const mu = modIndex;
        Psb = Pc * (mu * mu) / 2;
        
        const lsb = Math.max(0, state.fc - state.fm);
        const usb = state.fc + state.fm;
        sidebandFreqsText = `LSB: ${lsb} Hz | USB: ${usb} Hz`;
        
        el.lblModIndex.innerHTML = 'Modulation Index (&mu;)';
        el.calcModIndex.textContent = modIndex.toFixed(2);
        el.calcBandwidth.textContent = `${bandwidth.toFixed(1)} Hz`;
        el.calcCarrierPower.textContent = `${Pc.toFixed(2)} W`;
        el.calcSidebandPower.textContent = `${Psb.toFixed(2)} W`;
        el.calcTotalPower.textContent = `${Pt.toFixed(2)} W`;
        el.lblSidebandFreqs.textContent = 'Sideband Freqs';
        el.calcSidebandFreqs.textContent = sidebandFreqsText;
        
        // Efficiency Progress Bar
        const eff = getEfficiency();
        const effPercent = eff * 100;
        el.efficiencyProgress.style.width = `${effPercent.toFixed(1)}%`;
        el.calcEfficiency.textContent = `${effPercent.toFixed(1)}%`;
        el.boxEfficiency.classList.remove('hidden');
    } else {
        const beta = modIndex;
        const J0 = besselJ(0, beta);
        Psb = Pc * (1 - J0 * J0);
        
        sidebandFreqsText = `Spacing: ±${state.fm} Hz`;

        el.lblModIndex.innerHTML = 'Modulation Index (&beta;)';
        el.calcModIndex.textContent = modIndex.toFixed(2);
        el.calcBandwidth.textContent = `${bandwidth.toFixed(1)} Hz`;
        el.calcCarrierPower.textContent = `${Pc.toFixed(2)} W`;
        el.calcSidebandPower.textContent = `${Psb.toFixed(2)} W`;
        el.calcTotalPower.textContent = `${Pt.toFixed(2)} W`;
        el.lblSidebandFreqs.textContent = 'Sideband Spacing';
        el.calcSidebandFreqs.textContent = sidebandFreqsText;

        el.boxEfficiency.classList.add('hidden');
    }
}

function updateStateFromSliders() {
    state.Ac = parseFloat(el.sldAc.value);
    state.fc = parseInt(el.sldfc.value);
    state.fm = parseInt(el.sldfm.value);
    state.noise = parseFloat(el.sldNoise.value);
    state.zoomX = parseFloat(el.sldZoomX.value);
    state.zoomY = parseFloat(el.sldZoomY.value);
    state.speed = parseFloat(el.sldSpeed.value);

    // Sync input value badges
    el.valAc.textContent = state.Ac.toFixed(1);
    el.valfc.textContent = state.fc;
    el.valfm.textContent = state.fm;
    el.valNoise.textContent = state.noise.toFixed(2);
    el.valZoomX.textContent = state.zoomX.toFixed(1);
    el.valZoomY.textContent = state.zoomY.toFixed(1);
    el.valSpeed.textContent = state.speed.toFixed(1);

    if (state.mode === 'AM') {
        // In AM, modulating index mu = Am/Ac
        // Let's bind Am and mu
        state.Am = parseFloat(el.sldAm.value);
        el.valAm.textContent = state.Am.toFixed(1);
        
        const mu = state.Am / state.Ac;
        el.sldmu.value = mu;
        el.valmu.textContent = mu.toFixed(2);
    } else {
        // In FM, sldAm is Am (V), but user dev is controlled by df
        state.Am = parseFloat(el.sldAm.value);
        el.valAm.textContent = state.Am.toFixed(1);

        state.df = parseInt(el.slddf.value);
        el.valdf.textContent = state.df;
        
        const beta = state.df / state.fm;
        el.valmu.textContent = beta.toFixed(2); // Displays beta in calculations
    }

    // Dynamic scope label updates
    const scaleFactor = 5 / state.zoomY;
    el.modulatedMaxY.textContent = `+${scaleFactor.toFixed(1)}V`;
    el.modulatedMinY.textContent = `-${scaleFactor.toFixed(1)}V`;

    updateCalculationReadouts();
}

// Bidirectional hook: if AM modulation index is dragged directly
el.sldmu.addEventListener('input', () => {
    if (state.mode === 'AM') {
        const targetMu = parseFloat(el.sldmu.value);
        // Calculate needed Am: Am = mu * Ac
        let targetAm = targetMu * state.Ac;
        if (targetAm > parseFloat(el.sldAm.max)) {
            targetAm = parseFloat(el.sldAm.max);
        }
        el.sldAm.value = targetAm.toFixed(1);
        updateStateFromSliders();
    }
});

// Setup slider change listeners
const sliders = [
    el.sldAc, el.sldfc, el.sldAm, el.sldfm, el.slddf, el.sldNoise,
    el.sldZoomX, el.sldZoomY, el.sldSpeed
];
sliders.forEach(slider => {
    slider.addEventListener('input', updateStateFromSliders);
});

// Toggle Modes: AM / FM switching
function setMode(mode) {
    state.mode = mode;
    if (mode === 'AM') {
        el.btnAM.classList.add('active');
        el.btnFM.classList.remove('active');
        el.wrapperMu.classList.remove('hidden');
        el.wrapperDev.classList.add('hidden');
        el.formulaAM.classList.remove('hidden');
        el.formulaFM.classList.add('hidden');
        el.legendEnvelope.classList.remove('hidden');
        
        // AM defaults
        el.sldAm.min = "0.0";
        el.sldAm.max = "5.0";
        el.sldAm.value = "2.0";
        el.sldAc.value = "2.5";
        el.sldfc.value = "400";
        el.sldfm.value = "30";

        el.noiseTheoryText.innerHTML = `
            Under clean conditions, both AM and FM recover messages perfectly. However, if you add <strong>channel noise (&sigma;)</strong>, the AM modulated envelope gets directly distorted, causing noise in the reconstructed message. In contrast, FM information is encoded in the <em>zero-crossings</em> (frequency), rendering it highly immune to amplitude spikes.
        `;
    } else {
        el.btnAM.classList.remove('active');
        el.btnFM.classList.add('active');
        el.wrapperMu.classList.add('hidden');
        el.wrapperDev.classList.remove('hidden');
        el.formulaAM.classList.add('hidden');
        el.formulaFM.classList.remove('hidden');
        el.legendEnvelope.classList.add('hidden');

        // FM defaults
        el.sldAm.min = "0.0";
        el.sldAm.max = "5.0";
        el.sldAm.value = "2.5";
        el.sldAc.value = "2.5";
        el.sldfc.value = "400";
        el.sldfm.value = "30";
        el.slddf.value = "75";

        el.noiseTheoryText.innerHTML = `
            In FM, the amplitude of the modulated wave remains constant, but its <strong>frequency changes dynamically</strong> based on the message. Adding noise affects the peaks, but an FM receiver uses an <em>amplitude limiter</em> to slice off amplitude spikes, recovering the frequency zero-crossings cleanly. This explains why FM sounds static-free compared to AM!
        `;
    }
    updateStateFromSliders();
}

el.btnAM.addEventListener('click', () => setMode('AM'));
el.btnFM.addEventListener('click', () => setMode('FM'));

// Reset controls
el.btnReset.addEventListener('click', () => {
    setMode(state.mode); // Re-applies defaults for the current mode
    el.sldNoise.value = "0.00";
    el.sldZoomX.value = "1.0";
    el.sldZoomY.value = "1.0";
    el.sldSpeed.value = "1.0";
    updateStateFromSliders();
});

// Play/Pause button
el.btnPlayPause.addEventListener('click', () => {
    state.isPlaying = !state.isPlaying;
    if (state.isPlaying) {
        el.iconPlay.style.display = 'none';
        el.iconPause.style.display = 'block';
        el.txtPlayPause.textContent = 'Pause Simulation';
    } else {
        el.iconPlay.style.display = 'block';
        el.iconPause.style.display = 'none';
        el.txtPlayPause.textContent = 'Resume Simulation';
    }
});

// ==========================================================================
// INTERACTIVE FORMULA TERM HIGHLIGHTS
// ==========================================================================

// Map of formula elements to their matching control slider containers
const termSliderMap = {
    'Ac': 'Ac',
    'Am': 'Am',
    'mu': 'mu',
    'beta': 'df',
    'fc': 'fc',
    'fm': 'fm'
};

document.querySelectorAll('.math-item').forEach(item => {
    item.addEventListener('mouseenter', (e) => {
        const term = e.currentTarget.getAttribute('data-term');
        state.hoveredTerm = term;
        
        // Highlight corresponding slider
        const sliderHighlightId = termSliderMap[term];
        if (sliderHighlightId) {
            const wrapper = document.querySelector(`[data-highlight="${sliderHighlightId}"]`);
            if (wrapper) {
                wrapper.classList.add('active-highlight');
            }
        }

        // Highlight matching scope card (Carrier / Message / Modulated)
        if (term === 'Ac' || term === 'fc') {
            document.querySelector('[data-scope="carrier"]').classList.add('active-highlight');
        } else if (term === 'Am' || term === 'fm') {
            document.querySelector('[data-scope="message"]').classList.add('active-highlight');
        } else if (term === 'mu' || term === 'beta') {
            document.querySelector('[data-scope="modulated"]').classList.add('active-highlight');
        }
    });

    item.addEventListener('mouseleave', (e) => {
        const term = e.currentTarget.getAttribute('data-term');
        state.hoveredTerm = null;
        
        // Remove highlight from sliders
        const sliderHighlightId = termSliderMap[term];
        if (sliderHighlightId) {
            const wrapper = document.querySelector(`[data-highlight="${sliderHighlightId}"]`);
            if (wrapper) {
                wrapper.classList.remove('active-highlight');
            }
        }

        // Remove scope highlight
        document.querySelectorAll('.scope-card').forEach(card => {
            card.classList.remove('active-highlight');
        });
    });
});

// ==========================================================================
// CANVAS INTERACTION (MOUSE HOVER TOOLTIPS)
// ==========================================================================

function getCanvasMouseCoords(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    // Account for high-DPI canvas backing scale
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    return { x, y };
}

function registerCanvasMouseEvents(canvas, scopeKey) {
    canvas.addEventListener('mousemove', (e) => {
        state.mouse[scopeKey].active = true;
        const coords = getCanvasMouseCoords(e, canvas);
        state.mouse[scopeKey].x = coords.x;
        state.mouse[scopeKey].y = coords.y;
    });
    canvas.addEventListener('mouseleave', () => {
        state.mouse[scopeKey].active = false;
        state.mouse[scopeKey].x = null;
        state.mouse[scopeKey].y = null;
    });
}

registerCanvasMouseEvents(el.cnvMessage, 'message');
registerCanvasMouseEvents(el.cnvCarrier, 'carrier');
registerCanvasMouseEvents(el.cnvModulated, 'modulated');

// ==========================================================================
// OSCILLOSCOPE DRAWING ENGINE
// ==========================================================================

function resizeCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    
    // Set actual buffer size scaled by device pixel ratio for super crisp rendering
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.height);
    
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
        
        // Style parameters remain standard CSS pixels
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
    }
}

function drawOscilloscopeGrid(ctx, w, h) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;

    // Vertical grid lines
    const gridSpacing = 40;
    for (let x = 0; x < w; x += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }

    // Horizontal grid lines
    for (let y = 0; y < h; y += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }

    // Center Axes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.5;
    
    // X-Axis (Center horizontal)
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Y-Axis (Center vertical, or left edge)
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.stroke();

    // Ticks on central axes
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    
    // Draw ticks along X-axis
    for (let x = 0; x < w; x += gridSpacing / 4) {
        ctx.beginPath();
        ctx.moveTo(x, h / 2 - 3);
        ctx.lineTo(x, h / 2 + 3);
        ctx.stroke();
    }

    // Draw ticks along Y-axis
    for (let y = 0; y < h; y += gridSpacing / 4) {
        ctx.beginPath();
        ctx.moveTo(w / 2 - 3, y);
        ctx.lineTo(w / 2 + 3, y);
        ctx.stroke();
    }

    ctx.restore();
}

/**
 * Draws coordinate tooltip overlays when hovering over canvas.
 */
function drawScopeTooltip(ctx, mouseState, w, h, waveFunc, readoutEl, color) {
    if (!mouseState.active || mouseState.x === null) return;
    
    // Get mouse X in CSS pixels (account for DPR scaling if we've already applied scale to ctx)
    // Actually, mouse coordinates are computed in buffer pixels, let's convert back to draw.
    const dpr = window.devicePixelRatio || 1;
    const mx = mouseState.x / dpr;
    
    if (mx < 0 || mx > w) return;

    // Calculate time value corresponding to mx
    const timeWindow = 0.04 / state.zoomX; // 40ms total window width
    const tOffset = (mx / w) * timeWindow;
    const tAbs = state.time + tOffset;
    
    // Sample the signal voltage at this time
    const val = waveFunc(tAbs);
    
    // Convert voltage to Y coordinate
    const centerY = h / 2;
    const pixelsPerVolt = (h / 10) * state.zoomY; // standard grid fits 10V full range (-5V to +5V)
    const my = centerY - val * pixelsPerVolt;

    // Update real-time label in scope card header
    readoutEl.textContent = `${val.toFixed(2)} V`;
    readoutEl.style.color = color;

    // Draw cursor vertical line
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, 0);
    ctx.lineTo(mx, h);
    ctx.stroke();

    // Draw tracking dot
    ctx.beginPath();
    ctx.arc(mx, my, 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Tooltip popup window
    ctx.save();
    const tooltipText = `t: ${(tOffset * 1000).toFixed(1)}ms | V: ${val.toFixed(2)}V`;
    ctx.font = `bold 10px ${el.cnvMessage.style.fontFamily || 'JetBrains Mono'}`;
    const textWidth = ctx.measureText(tooltipText).width;
    
    let boxX = mx + 10;
    let boxY = my - 15;
    
    // Boundary check so tooltip doesn't bleed off canvas edges
    if (boxX + textWidth + 10 > w) boxX = mx - textWidth - 20;
    if (boxY < 10) boxY = my + 15;
    if (boxY + 20 > h) boxY = h - 25;

    ctx.fillStyle = 'rgba(11, 15, 23, 0.85)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, textWidth + 12, 18, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(tooltipText, boxX + 6, boxY + 12);
    ctx.restore();
}

/**
 * Draws active formula highlighting guide lines on canvases.
 */
function drawHighlightOverlay(ctx, w, h, scopeType) {
    if (!state.hoveredTerm) return;
    
    const centerY = h / 2;
    const pixelsPerVolt = (h / 10) * state.zoomY;
    const timeWindow = 0.04 / state.zoomX;

    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    
    if (scopeType === 'message') {
        if (state.hoveredTerm === 'Am') {
            // Draw horizontal lines representing Message Amplitude (Am)
            const yOffset = state.Am * pixelsPerVolt;
            
            ctx.strokeStyle = 'rgba(0, 240, 255, 0.6)'; // Cyan
            ctx.beginPath();
            ctx.moveTo(0, centerY - yOffset);
            ctx.lineTo(w, centerY - yOffset);
            ctx.moveTo(0, centerY + yOffset);
            ctx.lineTo(w, centerY + yOffset);
            ctx.stroke();
            
            // Labels
            ctx.fillStyle = '#00f0ff';
            ctx.font = '10px Outfit';
            ctx.fillText(`+Am = ${state.Am.toFixed(1)}V`, 10, centerY - yOffset - 5);
            ctx.fillText(`-Am = -${state.Am.toFixed(1)}V`, 10, centerY + yOffset + 12);
        }
        else if (state.hoveredTerm === 'fm') {
            // Draw vertical markers representing one message period Tm = 1 / fm
            const Tm = 1 / state.fm;
            const pxWidth = (Tm / timeWindow) * w;
            const startX = w / 2;
            const endX = startX + pxWidth;
            
            if (endX <= w) {
                ctx.strokeStyle = 'rgba(0, 240, 255, 0.7)';
                ctx.setLineDash([]);
                
                // Draw bracket
                ctx.beginPath();
                ctx.moveTo(startX, centerY - 20);
                ctx.lineTo(startX, centerY - 35);
                ctx.lineTo(endX, centerY - 35);
                ctx.lineTo(endX, centerY - 20);
                ctx.stroke();
                
                // Label
                ctx.fillStyle = '#00f0ff';
                ctx.font = 'bold 10px Outfit';
                ctx.textAlign = 'center';
                ctx.fillText(`Period Tm = ${(Tm * 1000).toFixed(1)}ms (1/fm)`, (startX + endX) / 2, centerY - 40);
            }
        }
    } 
    else if (scopeType === 'carrier') {
        if (state.hoveredTerm === 'Ac') {
            // Draw carrier amplitude lines
            const yOffset = state.Ac * pixelsPerVolt;
            ctx.strokeStyle = 'rgba(255, 0, 160, 0.6)'; // Magenta
            
            ctx.beginPath();
            ctx.moveTo(0, centerY - yOffset);
            ctx.lineTo(w, centerY - yOffset);
            ctx.moveTo(0, centerY + yOffset);
            ctx.lineTo(w, centerY + yOffset);
            ctx.stroke();
            
            ctx.fillStyle = '#ff00a0';
            ctx.font = '10px Outfit';
            ctx.fillText(`+Ac = ${state.Ac.toFixed(1)}V`, 10, centerY - yOffset - 5);
            ctx.fillText(`-Ac = -${state.Ac.toFixed(1)}V`, 10, centerY + yOffset + 12);
        }
        else if (state.hoveredTerm === 'fc') {
            // Draw carrier wavelength period
            const Tc = 1 / state.fc;
            const pxWidth = (Tc / timeWindow) * w;
            const startX = w / 2 - pxWidth / 2;
            const endX = startX + pxWidth;
            
            ctx.strokeStyle = 'rgba(255, 0, 160, 0.7)';
            ctx.setLineDash([]);
            
            ctx.beginPath();
            ctx.moveTo(startX, centerY + 20);
            ctx.lineTo(startX, centerY + 35);
            ctx.lineTo(endX, centerY + 35);
            ctx.lineTo(endX, centerY + 20);
            ctx.stroke();
            
            ctx.fillStyle = '#ff00a0';
            ctx.font = 'bold 10px Outfit';
            ctx.textAlign = 'center';
            ctx.fillText(`Period Tc = ${(Tc * 1000).toFixed(2)}ms (1/fc)`, (startX + endX) / 2, centerY + 48);
        }
    } 
    else if (scopeType === 'modulated') {
        if (state.hoveredTerm === 'Ac') {
            // Show Carrier base amplitude in modulated wave
            const yOffset = state.Ac * pixelsPerVolt;
            ctx.strokeStyle = 'rgba(255, 0, 160, 0.4)';
            ctx.beginPath();
            ctx.moveTo(0, centerY - yOffset);
            ctx.lineTo(w, centerY - yOffset);
            ctx.moveTo(0, centerY + yOffset);
            ctx.lineTo(w, centerY + yOffset);
            ctx.stroke();
        } 
        else if (state.hoveredTerm === 'mu' && state.mode === 'AM') {
            // Draw markers showing peak and trough envelopes for AM mod-index
            const yMax = (state.Ac + state.Am) * pixelsPerVolt;
            const yMin = (state.Ac - state.Am) * pixelsPerVolt;
            
            ctx.strokeStyle = 'rgba(160, 32, 240, 0.6)'; // Purple
            ctx.beginPath();
            // Maximum envelope peak
            ctx.moveTo(0, centerY - yMax); ctx.lineTo(w, centerY - yMax);
            // Minimum envelope trough
            ctx.moveTo(0, centerY - yMin); ctx.lineTo(w, centerY - yMin);
            ctx.stroke();
            
            ctx.fillStyle = '#a020f0';
            ctx.font = '10px Outfit';
            ctx.fillText(`Max Envelope Peak: Ac + Am = ${(state.Ac + state.Am).toFixed(1)}V`, 10, centerY - yMax - 5);
            ctx.fillText(`Min Envelope Trough: Ac - Am = ${(state.Ac - state.Am).toFixed(1)}V`, 10, centerY - yMin + 12);
        }
        else if (state.hoveredTerm === 'beta' && state.mode === 'FM') {
            // Draw markers showing frequency deviation intervals
            const maxF = state.fc + state.df;
            const minF = state.fc - state.df;
            
            ctx.fillStyle = '#a020f0';
            ctx.font = 'bold 10px Outfit';
            ctx.fillText(`Max Frequency Swing: fc + Δf = ${maxF} Hz (at Message Peaks)`, 10, 20);
            ctx.fillText(`Min Frequency Swing: fc - Δf = ${minF} Hz (at Message Troughs)`, 10, h - 12);
        }
    }
    ctx.restore();
}

// ==========================================================================
// RENDER WAVEFORMS
// ==========================================================================

function drawMessageScope() {
    const canvas = el.cnvMessage;
    const ctx = canvas.getContext('2d');
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);

    ctx.clearRect(0, 0, w, h);
    drawOscilloscopeGrid(ctx, w, h);

    const timeWindow = 0.04 / state.zoomX;
    const centerY = h / 2;
    const pixelsPerVolt = (h / 10) * state.zoomY;

    // Mathematical sampler function for Message Signal
    const getMessageVal = (t) => state.Am * Math.cos(2 * Math.PI * state.fm * t);

    // Render message wave
    ctx.save();
    ctx.strokeStyle = '#00f0ff';
    ctx.shadowColor = 'rgba(0, 240, 255, 0.3)';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 2;
    ctx.beginPath();

    let started = false;
    for (let x = 0; x < w; x++) {
        const tOffset = (x / w) * timeWindow;
        const tAbs = state.time + tOffset;
        const val = getMessageVal(tAbs);
        const y = centerY - val * pixelsPerVolt;
        
        if (!started) {
            ctx.moveTo(x, y);
            started = true;
        } else {
            ctx.lineTo(x, y);
        }
    }
    ctx.stroke();
    ctx.restore();

    drawHighlightOverlay(ctx, w, h, 'message');
    
    // Readout reset or update
    if (!state.mouse.message.active) {
        // Average value readout when not hovering
        el.readoutMessage.textContent = `${state.Am.toFixed(1)} Vₚₖ`;
        el.readoutMessage.style.color = '#00f0ff';
    } else {
        drawScopeTooltip(ctx, state.mouse.message, w, h, getMessageVal, el.readoutMessage, '#00f0ff');
    }
}

function drawCarrierScope() {
    const canvas = el.cnvCarrier;
    const ctx = canvas.getContext('2d');
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);

    ctx.clearRect(0, 0, w, h);
    drawOscilloscopeGrid(ctx, w, h);

    const timeWindow = 0.04 / state.zoomX;
    const centerY = h / 2;
    const pixelsPerVolt = (h / 10) * state.zoomY;

    // Carrier Wave Sampler
    const getCarrierVal = (t) => state.Ac * Math.cos(2 * Math.PI * state.fc * t);

    // Render carrier wave
    ctx.save();
    ctx.strokeStyle = '#ff00a0';
    ctx.shadowColor = 'rgba(255, 0, 160, 0.3)';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.5;
    ctx.beginPath();

    let started = false;
    for (let x = 0; x < w; x++) {
        const tOffset = (x / w) * timeWindow;
        const tAbs = state.time + tOffset;
        const val = getCarrierVal(tAbs);
        const y = centerY - val * pixelsPerVolt;
        
        if (!started) {
            ctx.moveTo(x, y);
            started = true;
        } else {
            ctx.lineTo(x, y);
        }
    }
    ctx.stroke();
    ctx.restore();

    drawHighlightOverlay(ctx, w, h, 'carrier');

    if (!state.mouse.carrier.active) {
        el.readoutCarrier.textContent = `${state.Ac.toFixed(1)} Vₚₖ`;
        el.readoutCarrier.style.color = '#ff00a0';
    } else {
        drawScopeTooltip(ctx, state.mouse.carrier, w, h, getCarrierVal, el.readoutCarrier, '#ff00a0');
    }
}

function drawModulatedScope() {
    const canvas = el.cnvModulated;
    const ctx = canvas.getContext('2d');
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);

    ctx.clearRect(0, 0, w, h);
    drawOscilloscopeGrid(ctx, w, h);

    const timeWindow = 0.04 / state.zoomX;
    const centerY = h / 2;
    const pixelsPerVolt = (h / 10) * state.zoomY;

    // Modulated Signal & Envelope Sampler Physics
    const getEnvelopeVal = (t) => state.Ac + state.Am * Math.cos(2 * Math.PI * state.fm * t);
    
    const getModulatedVal = (t) => {
        let cleanSignal = 0;
        if (state.mode === 'AM') {
            // s(t) = [Ac + Am*cos(2pi*fm*t)] * cos(2pi*fc*t)
            cleanSignal = getEnvelopeVal(t) * Math.cos(2 * Math.PI * state.fc * t);
        } else {
            // FM: s(t) = Ac * cos(2pi*fc*t + beta*sin(2pi*fm*t))
            const beta = state.df / state.fm;
            const phase = 2 * Math.PI * state.fc * t + beta * Math.sin(2 * Math.PI * state.fm * t);
            cleanSignal = state.Ac * Math.cos(phase);
        }

        // Apply additive Gaussian channel noise
        if (state.noise > 0) {
            return cleanSignal + getGaussianNoise() * state.noise;
        }
        return cleanSignal;
    };

    // 1. Draw Envelope Overlay (AM Only)
    if (state.mode === 'AM') {
        ctx.save();
        ctx.strokeStyle = '#ffaa00';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        
        // Upper envelope
        ctx.beginPath();
        for (let x = 0; x < w; x++) {
            const tOffset = (x / w) * timeWindow;
            const tAbs = state.time + tOffset;
            const env = getEnvelopeVal(tAbs);
            const y = centerY - env * pixelsPerVolt;
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Lower envelope
        ctx.beginPath();
        for (let x = 0; x < w; x++) {
            const tOffset = (x / w) * timeWindow;
            const tAbs = state.time + tOffset;
            const env = -getEnvelopeVal(tAbs);
            const y = centerY - env * pixelsPerVolt;
            if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
    }

    // 2. Draw Modulated signal wave
    ctx.save();
    ctx.strokeStyle = '#39ff14';
    ctx.shadowColor = 'rgba(57, 255, 20, 0.3)';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.5;
    ctx.beginPath();

    let started = false;
    for (let x = 0; x < w; x++) {
        const tOffset = (x / w) * timeWindow;
        const tAbs = state.time + tOffset;
        const val = getModulatedVal(tAbs);
        const y = centerY - val * pixelsPerVolt;
        
        if (!started) {
            ctx.moveTo(x, y);
            started = true;
        } else {
            ctx.lineTo(x, y);
        }
    }
    ctx.stroke();
    ctx.restore();

    drawHighlightOverlay(ctx, w, h, 'modulated');

    if (!state.mouse.modulated.active) {
        if (state.mode === 'AM') {
            const maxVal = state.Ac + state.Am;
            el.readoutModulated.textContent = `${maxVal.toFixed(1)} Vₘₐₓ`;
        } else {
            el.readoutModulated.textContent = `${state.Ac.toFixed(1)} Vₚₖ`;
        }
        el.readoutModulated.style.color = '#39ff14';
    } else {
        drawScopeTooltip(ctx, state.mouse.modulated, w, h, getModulatedVal, el.readoutModulated, '#39ff14');
    }
}

// ==========================================================================
// RENDER FREQUENCY SPECTRUM (SPECTRUM ANALYZER)
// ==========================================================================

function drawSpectrumAnalyzer() {
    const canvas = el.cnvSpectrum;
    const ctx = canvas.getContext('2d');
    const w = canvas.width / (window.devicePixelRatio || 1);
    const h = canvas.height / (window.devicePixelRatio || 1);

    ctx.clearRect(0, 0, w, h);

    // Spectrum Analyzer background layout
    ctx.save();
    ctx.fillStyle = '#030508';
    ctx.fillRect(0, 0, w, h);
    
    // Grid Lines (Horizontal amplitude references and vertical frequency bands)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    const freqSteps = 6;
    const maxFreq = 1200; // Display range 0 to 1200 Hz
    
    for (let i = 1; i < freqSteps; i++) {
        const f = (maxFreq / freqSteps) * i;
        const x = (f / maxFreq) * (w - 60) + 40;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h - 25); ctx.stroke();
        
        // Label
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.font = '9px JetBrains Mono';
        ctx.textAlign = 'center';
        ctx.fillText(`${f}`, x, h - 12);
    }
    
    // Axis line
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.moveTo(40, h - 25);
    ctx.lineTo(w - 20, h - 25);
    ctx.stroke();
    
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillText('Frequency (Hz)', w / 2, h - 2);
    ctx.fillText('0.0', 40, h - 12);

    // Y Axis vertical ticks (Magnitude / Volts)
    ctx.beginPath();
    ctx.moveTo(40, 10);
    ctx.lineTo(40, h - 25);
    ctx.stroke();
    ctx.restore();

    // Map frequency (Hz) to Canvas X pixel
    const fToX = (freq) => {
        const span = w - 60;
        return 40 + (freq / maxFreq) * span;
    };

    // Map amplitude (V) to Canvas Y pixel
    const ampToY = (amp) => {
        const plotH = h - 35;
        // Standard max display amplitude is 5.0V
        const yVal = (amp / 5.0) * plotH;
        return (h - 25) - yVal;
    };

    // 1. Draw Gaussian channel noise floor if active
    if (state.noise > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        let started = false;
        
        for (let x = 40; x < w - 20; x += 2) {
            // Generate a random noise amplitude spike proportional to noise level
            const noiseAmp = Math.random() * state.noise * 0.4;
            const y = ampToY(noiseAmp);
            if (!started) {
                ctx.moveTo(x, y); started = true;
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();
        ctx.restore();
    }

    // List of spectral lines to draw {freq, amp, label}
    let components = [];

    if (state.mode === 'AM') {
        const mu = state.Am / state.Ac;
        const carrierAmp = state.Ac;
        const sidebandAmp = (mu * state.Ac) / 2; // (Am / 2)

        components.push({ freq: state.fc, amp: carrierAmp, label: 'fc' });
        if (state.fc - state.fm > 0) {
            components.push({ freq: state.fc - state.fm, amp: sidebandAmp, label: 'fc-fm' });
        }
        components.push({ freq: state.fc + state.fm, amp: sidebandAmp, label: 'fc+fm' });
    } 
    else {
        // FM Modulation spectrum using Bessel coefficient functions
        const beta = state.df / state.fm;
        const carrierAmp = state.Ac;

        // Bessel component threshold. Sidebands with amplitude smaller than 0.05V are omitted
        // Loop through carrier (n=0) and sidebands up to n=8
        for (let n = -8; n <= 8; n++) {
            const freqComp = state.fc + n * state.fm;
            if (freqComp <= 0 || freqComp > maxFreq) continue;
            
            // Amplitude at sideband is Ac * |Jn(beta)|
            const coeff = Math.abs(besselJ(Math.abs(n), beta));
            const componentAmp = carrierAmp * coeff;
            
            if (componentAmp > 0.02) {
                components.push({
                    freq: freqComp,
                    amp: componentAmp,
                    label: n === 0 ? 'fc' : (n > 0 ? `fc+${n}fm` : `fc-${Math.abs(n)}fm`)
                });
            }
        }
    }

    // 2. Render spectral components as glowing spikes
    components.forEach(comp => {
        const x = fToX(comp.freq);
        const y = ampToY(comp.amp);
        const baselineY = h - 25;

        if (x < 40 || x > w - 20) return; // Out of display boundaries

        ctx.save();
        
        // Gradient color for spectrum spikes
        const grad = ctx.createLinearGradient(x, baselineY, x, y);
        grad.addColorStop(0, 'rgba(138, 43, 226, 0.2)'); // Violet transparent
        grad.addColorStop(1, '#a020f0');                 // Bright purple
        
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, baselineY);
        ctx.lineTo(x, y);
        ctx.stroke();

        // White core inside spike for retro feel
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, baselineY);
        ctx.lineTo(x, y);
        ctx.stroke();

        // Glowing cap dot
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#a020f0';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fill();

        // Draw frequency text tag above peak if hovered or for carrier
        if (comp.label === 'fc' || (state.hoveredTerm === 'fc' && comp.label === 'fc') || 
            ((state.hoveredTerm === 'fm' || state.hoveredTerm === 'mu' || state.hoveredTerm === 'beta') && comp.label !== 'fc')) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 9px Outfit';
            ctx.textAlign = 'center';
            ctx.fillText(`${comp.amp.toFixed(2)}V`, x, y - 10);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
            ctx.fillText(comp.label, x, baselineY + 12);
        }

        ctx.restore();
    });

    // Draw spectrum envelope curve connecting peak points (only if we have components)
    if (components.length > 1) {
        // Sort components by frequency to build path correctly
        components.sort((a, b) => a.freq - b.freq);

        ctx.save();
        ctx.strokeStyle = 'rgba(160, 32, 240, 0.25)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        
        let pathStarted = false;
        
        // Zero bound starts
        const startX = fToX(components[0].freq - state.fm);
        if (startX >= 40) {
            ctx.moveTo(startX, h - 25);
            pathStarted = true;
        }

        components.forEach(comp => {
            const x = fToX(comp.freq);
            const y = ampToY(comp.amp);
            if (x >= 40 && x <= w - 20) {
                if (!pathStarted) {
                    ctx.moveTo(x, y);
                    pathStarted = true;
                } else {
                    ctx.lineTo(x, y);
                }
            }
        });

        const endX = fToX(components[components.length - 1].freq + state.fm);
        if (endX <= w - 20 && pathStarted) {
            ctx.lineTo(endX, h - 25);
        }

        ctx.stroke();
        ctx.restore();
    }
}

// ==========================================================================
// CORE ANIMATION LOOP
// ==========================================================================

let lastTime = 0;

function animationTick(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const elapsed = timestamp - lastTime;
    lastTime = timestamp;

    // Run canvas resizes dynamically (adapts to layout transitions fluidly)
    resizeCanvas(el.cnvMessage);
    resizeCanvas(el.cnvCarrier);
    resizeCanvas(el.cnvModulated);
    resizeCanvas(el.cnvSpectrum);

    if (state.isPlaying && state.speed > 0) {
        // Increment timeline coordinates based on elapsed time and play coefficient
        // Scales scrolling rate relative to real time step so waves move smoothly
        const dt = 0.0000025 * state.speed * elapsed;
        state.time += dt;
        
        // Keep state.time bounded to prevent floating-point drift over hours
        if (state.time > 1000.0) {
            state.time = 0.0;
        }
    }

    // Execute drawing instructions
    drawMessageScope();
    drawCarrierScope();
    drawModulatedScope();
    drawSpectrumAnalyzer();

    requestAnimationFrame(animationTick);
}

// Initialize application state
window.addEventListener('DOMContentLoaded', () => {
    // Initial parameter calculations setup
    updateStateFromSliders();
    
    // Tab Switching logic
    document.querySelectorAll('.tab-nav-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const tabId = btn.getAttribute('data-tab');
            
            // Remove active classes
            document.querySelectorAll('.tab-nav-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            
            // Set active
            btn.classList.add('active');
            const targetPane = document.getElementById(`tab-${tabId}`);
            if (targetPane) {
                targetPane.classList.add('active');
            }
        });
    });

    // Rebind hover listeners on math elements inside tables to ensure full coverage
    document.querySelectorAll('.math-item').forEach(item => {
        // Remove existing if any, and add (prevents duplicate bindings just in case)
        const term = item.getAttribute('data-term');
        
        item.addEventListener('mouseenter', (e) => {
            state.hoveredTerm = term;
            const sliderHighlightId = termSliderMap[term];
            if (sliderHighlightId) {
                const wrapper = document.querySelector(`[data-highlight="${sliderHighlightId}"]`);
                if (wrapper) wrapper.classList.add('active-highlight');
            }
            if (term === 'Ac' || term === 'fc') {
                document.querySelector('[data-scope="carrier"]').classList.add('active-highlight');
            } else if (term === 'Am' || term === 'fm') {
                document.querySelector('[data-scope="message"]').classList.add('active-highlight');
            } else if (term === 'mu' || term === 'beta') {
                document.querySelector('[data-scope="modulated"]').classList.add('active-highlight');
            }
        });

        item.addEventListener('mouseleave', () => {
            state.hoveredTerm = null;
            const sliderHighlightId = termSliderMap[term];
            if (sliderHighlightId) {
                const wrapper = document.querySelector(`[data-highlight="${sliderHighlightId}"]`);
                if (wrapper) wrapper.classList.remove('active-highlight');
            }
            document.querySelectorAll('.scope-card').forEach(card => {
                card.classList.remove('active-highlight');
            });
        });
    });
    
    // Kick off animation loop
    requestAnimationFrame(animationTick);
});
