
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { getStrategicHint, TargetCandidate } from '../services/geminiService';
import { Point, Bubble, Particle, BubbleColor, DebugInfo } from '../types';
import { Loader2, Trophy, BrainCircuit, Play, MousePointerClick, Eye, Terminal, Target, Lightbulb, Monitor, Zap, AlertCircle, Camera } from 'lucide-react';

const PINCH_THRESHOLD = 0.05;
const FRICTION = 0.998; 

const BUBBLE_RADIUS = 22;
const ROW_HEIGHT = BUBBLE_RADIUS * Math.sqrt(3);
const GRID_COLS = 12;
const GRID_ROWS = 8;
const SLINGSHOT_BOTTOM_OFFSET = 220;

const MAX_DRAG_DIST = 180;
const MIN_FORCE_MULT = 0.15;
const MAX_FORCE_MULT = 0.45;

const COLOR_CONFIG: Record<BubbleColor, { hex: string, points: number, label: string }> = {
  red:    { hex: '#ef5350', points: 100, label: 'Red' },
  blue:   { hex: '#42a5f5', points: 150, label: 'Blue' },
  green:  { hex: '#66bb6a', points: 200, label: 'Green' },
  yellow: { hex: '#ffee58', points: 250, label: 'Yellow' },
  purple: { hex: '#ab47bc', points: 300, label: 'Purple' },
  orange: { hex: '#ffa726', points: 500, label: 'Orange' }
};

const COLOR_KEYS: BubbleColor[] = ['red', 'blue', 'green', 'yellow', 'purple', 'orange'];

const adjustColor = (color: string, amount: number) => {
    const hex = color.replace('#', '');
    const r = Math.max(0, Math.min(255, parseInt(hex.substring(0, 2), 16) + amount));
    const g = Math.max(0, Math.min(255, parseInt(hex.substring(2, 4), 16) + amount));
    const b = Math.max(0, Math.min(255, parseInt(hex.substring(4, 6), 16) + amount));
    const componentToHex = (c: number) => {
        const hex = c.toString(16);
        return hex.length === 1 ? "0" + hex : hex;
    };
    return "#" + componentToHex(r) + componentToHex(g) + componentToHex(b);
};

const TacticalSlingshot: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameContainerRef = useRef<HTMLDivElement>(null);
  
  const ballPos = useRef<Point>({ x: 0, y: 0 });
  const ballVel = useRef<Point>({ x: 0, y: 0 });
  const anchorPos = useRef<Point>({ x: 0, y: 0 });
  const isPinching = useRef<boolean>(false);
  const isFlying = useRef<boolean>(false);
  const flightStartTime = useRef<number>(0);
  const bubbles = useRef<Bubble[]>([]);
  const particles = useRef<Particle[]>([]);
  const scoreRef = useRef<number>(0);
  
  const aimTargetRef = useRef<Point | null>(null);
  const isAiThinkingRef = useRef<boolean>(false);
  const captureRequestRef = useRef<boolean>(false);
  const selectedColorRef = useRef<BubbleColor>('red');
  
  const [hasStarted, setHasStarted] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<string>("System Standby");
  const [error, setError] = useState<string | null>(null);
  const [aiHint, setAiHint] = useState<string | null>("Initializing tactical engine...");
  const [aiRationale, setAiRationale] = useState<string | null>(null);
  const [aimTarget, setAimTarget] = useState<Point | null>(null);
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [selectedColor, setSelectedColor] = useState<BubbleColor>('red');
  const [availableColors, setAvailableColors] = useState<BubbleColor[]>([]);
  const [aiRecommendedColor, setAiRecommendedColor] = useState<BubbleColor | null>(null);
  const [debugInfo, setDebugInfo] = useState<DebugInfo | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem('tactical_slingshot_high_score');
    if (saved) setHighScore(parseInt(saved, 10));
  }, []);

  useEffect(() => {
    if (score > highScore) {
      setHighScore(score);
      localStorage.setItem('tactical_slingshot_high_score', score.toString());
    }
  }, [score, highScore]);

  useEffect(() => { selectedColorRef.current = selectedColor; }, [selectedColor]);
  useEffect(() => { aimTargetRef.current = aimTarget; }, [aimTarget]);
  useEffect(() => { isAiThinkingRef.current = isAiThinking; }, [isAiThinking]);
  
  const getBubblePos = (row: number, col: number, width: number) => {
    const xOffset = (width - (GRID_COLS * BUBBLE_RADIUS * 2)) / 2 + BUBBLE_RADIUS;
    const isOdd = row % 2 !== 0;
    const x = xOffset + col * (BUBBLE_RADIUS * 2) + (isOdd ? BUBBLE_RADIUS : 0);
    const y = BUBBLE_RADIUS + row * ROW_HEIGHT;
    return { x, y };
  };

  const updateAvailableColors = () => {
    const activeColors = new Set<BubbleColor>();
    bubbles.current.forEach(b => { if (b.active) activeColors.add(b.color); });
    setAvailableColors(Array.from(activeColors));
    if (!activeColors.has(selectedColorRef.current) && activeColors.size > 0) {
        setSelectedColor(Array.from(activeColors)[0]);
    }
  };

  const initGrid = useCallback((width: number) => {
    const newBubbles: Bubble[] = [];
    for (let r = 0; r < 5; r++) { 
      for (let c = 0; c < (r % 2 !== 0 ? GRID_COLS - 1 : GRID_COLS); c++) {
        if (Math.random() > 0.1) {
            const { x, y } = getBubblePos(r, c, width);
            newBubbles.push({
              id: `${r}-${c}`, row: r, col: c, x, y,
              color: COLOR_KEYS[Math.floor(Math.random() * COLOR_KEYS.length)],
              active: true
            });
        }
      }
    }
    bubbles.current = newBubbles;
    updateAvailableColors();
    setTimeout(() => { captureRequestRef.current = true; }, 1500);
  }, []);

  const createExplosion = (x: number, y: number, color: string) => {
    for (let i = 0; i < 15; i++) {
      particles.current.push({
        x, y, vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 12, life: 1.0, color
      });
    }
  };

  const checkMatches = (startBubble: Bubble) => {
    const toCheck = [startBubble], visited = new Set<string>(), matches: Bubble[] = [];
    const targetColor = startBubble.color;
    while (toCheck.length > 0) {
      const current = toCheck.pop()!;
      if (visited.has(current.id)) continue;
      visited.add(current.id);
      if (current.color === targetColor) {
        matches.push(current);
        toCheck.push(...bubbles.current.filter(b => b.active && !visited.has(b.id) && isNeighbor(current, b)));
      }
    }
    if (matches.length >= 3) {
      let points = 0;
      matches.forEach(b => {
        b.active = false;
        createExplosion(b.x, b.y, COLOR_CONFIG[b.color].hex);
        points += COLOR_CONFIG[targetColor].points;
      });
      scoreRef.current += Math.floor(points * (matches.length > 3 ? 1.5 : 1.0));
      setScore(scoreRef.current);
      return true;
    }
    return false;
  };

  const isNeighbor = (a: Bubble, b: Bubble) => {
    const dr = b.row - a.row, dc = b.col - a.col;
    if (Math.abs(dr) > 1) return false;
    if (dr === 0) return Math.abs(dc) === 1;
    return a.row % 2 !== 0 ? (dc === 0 || dc === 1) : (dc === -1 || dc === 0);
  };

  const performAiAnalysis = async (screenshot: string) => {
    isAiThinkingRef.current = true;
    setIsAiThinking(true);
    setAiHint("Analyzing tactical options...");
    
    const validTargets: TargetCandidate[] = [];
    const visited = new Set<string>();
    bubbles.current.filter(b => b.active).forEach(b => {
        if (visited.has(b.id)) return;
        const cluster: Bubble[] = [];
        const q = [b];
        visited.add(b.id);
        while (q.length > 0) {
            const curr = q.shift()!;
            cluster.push(curr);
            bubbles.current.filter(n => n.active && n.color === b.color && !visited.has(n.id) && isNeighbor(curr, n))
                .forEach(n => { visited.add(n.id); q.push(n); });
        }
        validTargets.push({
            id: b.id, color: b.color, size: cluster.length, row: b.row, col: b.col,
            pointsPerBubble: COLOR_CONFIG[b.color].points,
            description: b.col < GRID_COLS / 3 ? "Left" : b.col > 2 * GRID_COLS / 3 ? "Right" : "Center"
        });
    });

    const maxRow = bubbles.current.reduce((max, b) => b.active ? Math.max(max, b.row) : max, 0);
    const canvasWidth = canvasRef.current?.width || 1000;

    getStrategicHint(screenshot, validTargets, maxRow).then(aiResponse => {
        const { hint, debug } = aiResponse;
        setDebugInfo(debug);
        setAiHint(hint.message);
        setAiRationale(hint.rationale || null);
        if (typeof hint.targetRow === 'number' && typeof hint.targetCol === 'number') {
            if (hint.recommendedColor) {
                setAiRecommendedColor(hint.recommendedColor);
                setSelectedColor(hint.recommendedColor);
            }
            setAimTarget(getBubblePos(hint.targetRow, hint.targetCol, canvasWidth));
        }
        isAiThinkingRef.current = false;
        setIsAiThinking(false);
    });
  };

  const drawBubble = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, colorKey: BubbleColor, glow: boolean = false) => {
    const config = COLOR_CONFIG[colorKey];
    const baseColor = config.hex;
    
    if (glow) {
        ctx.save();
        ctx.shadowBlur = 20;
        ctx.shadowColor = baseColor;
        ctx.beginPath();
        ctx.arc(x, y, radius + 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }

    const grad = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.3, radius * 0.1, x, y, radius);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.2, baseColor);
    grad.addColorStop(1, adjustColor(baseColor, -60));
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = adjustColor(baseColor, -80);
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  const startSystems = async () => {
    if (!videoRef.current || !canvasRef.current || !gameContainerRef.current) return;
    setHasStarted(true);
    setLoadingStatus("Verifying Vision Engine...");

    if (!window.Hands || !window.Camera) {
        setError("AI Vision scripts failed to load. Please check your internet connection.");
        return;
    }

    const video = videoRef.current, canvas = canvasRef.current, container = gameContainerRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    canvas.width = container.clientWidth || window.innerWidth;
    canvas.height = container.clientHeight || window.innerHeight;
    anchorPos.current = { x: canvas.width / 2, y: canvas.height - SLINGSHOT_BOTTOM_OFFSET };
    ballPos.current = { ...anchorPos.current };
    initGrid(canvas.width);

    setLoadingStatus("Activating Camera...");
    
    let hands = new window.Hands({ locateFile: (f: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}` });
    hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    
    hands.onResults((results: any) => {
      setLoadingStatus("");
      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(18, 18, 18, 0.85)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      let handPos: Point | null = null, pinchDist = 1.0;
      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        const idxTip = landmarks[8], thumbTip = landmarks[4];
        handPos = { x: (idxTip.x * canvas.width + thumbTip.x * canvas.width) / 2, y: (idxTip.y * canvas.height + thumbTip.y * canvas.height) / 2 };
        const dx = idxTip.x - thumbTip.x, dy = idxTip.y - thumbTip.y;
        pinchDist = Math.sqrt(dx * dx + dy * dy);
        if (window.drawConnectors) {
           window.drawConnectors(ctx, landmarks, window.HAND_CONNECTIONS, {color: '#669df6', lineWidth: 1});
           window.drawLandmarks(ctx, landmarks, {color: '#aecbfa', lineWidth: 1, radius: 2});
        }
      }
      
      const isLocked = isAiThinkingRef.current;
      if (!isLocked && handPos && pinchDist < PINCH_THRESHOLD && !isFlying.current) {
        if (!isPinching.current && Math.sqrt(Math.pow(handPos.x - ballPos.current.x, 2) + Math.pow(handPos.y - ballPos.current.y, 2)) < 100) {
           isPinching.current = true;
        }
        if (isPinching.current) {
            ballPos.current = { x: handPos.x, y: handPos.y };
            const dragDx = ballPos.current.x - anchorPos.current.x, dragDy = ballPos.current.y - anchorPos.current.y;
            const dragDist = Math.sqrt(dragDx*dragDx + dragDy*dragDy);
            if (dragDist > MAX_DRAG_DIST) {
                const angle = Math.atan2(dragDy, dragDx);
                ballPos.current.x = anchorPos.current.x + Math.cos(angle) * MAX_DRAG_DIST;
                ballPos.current.y = anchorPos.current.y + Math.sin(angle) * MAX_DRAG_DIST;
            }
        }
      } else if (isPinching.current && (!handPos || pinchDist >= PINCH_THRESHOLD || isLocked)) {
        isPinching.current = false;
        if (!isLocked) {
            const dx = anchorPos.current.x - ballPos.current.x, dy = anchorPos.current.y - ballPos.current.y;
            if (Math.sqrt(dx*dx + dy*dy) > 30) {
                isFlying.current = true;
                flightStartTime.current = performance.now();
                const p = Math.min(Math.sqrt(dx*dx + dy*dy) / MAX_DRAG_DIST, 1.0);
                const vm = MIN_FORCE_MULT + (MAX_FORCE_MULT - MIN_FORCE_MULT) * (p * p);
                ballVel.current = { x: dx * vm, y: dy * vm };
            } else { ballPos.current = { ...anchorPos.current }; }
        } else { ballPos.current = { ...anchorPos.current }; }
      } else if (!isFlying.current && !isPinching.current) {
          ballPos.current.x += (anchorPos.current.x - ballPos.current.x) * 0.15;
          ballPos.current.y += (anchorPos.current.y - ballPos.current.y) * 0.15;
      }

      if (isFlying.current) {
        const steps = 10;
        for (let i = 0; i < steps; i++) {
            ballPos.current.x += ballVel.current.x / steps; ballPos.current.y += ballVel.current.y / steps;
            if (ballPos.current.x < BUBBLE_RADIUS || ballPos.current.x > canvas.width - BUBBLE_RADIUS) ballVel.current.x *= -1;
            
            let collision = ballPos.current.y < BUBBLE_RADIUS;
            if (!collision) {
                for (const b of bubbles.current) {
                    if (b.active && Math.sqrt(Math.pow(ballPos.current.x - b.x, 2) + Math.pow(ballPos.current.y - b.y, 2)) < BUBBLE_RADIUS * 1.8) {
                        collision = true; break;
                    }
                }
            }
            if (collision) {
                isFlying.current = false;
                let bestDist = Infinity, bestRow = 0, bestCol = 0, bestX = 0, bestY = 0;
                for (let r = 0; r < GRID_ROWS + 5; r++) {
                    for (let c = 0; c < (r % 2 !== 0 ? GRID_COLS - 1 : GRID_COLS); c++) {
                        const { x, y } = getBubblePos(r, c, canvas.width);
                        if (bubbles.current.some(b => b.active && b.row === r && b.col === c)) continue;
                        const dist = Math.sqrt(Math.pow(ballPos.current.x - x, 2) + Math.pow(ballPos.current.y - y, 2));
                        if (dist < bestDist) { bestDist = dist; bestRow = r; bestCol = c; bestX = x; bestY = y; }
                    }
                }
                const nb: Bubble = { id: `${bestRow}-${bestCol}-${Date.now()}`, row: bestRow, col: bestCol, x: bestX, y: bestY, color: selectedColorRef.current, active: true };
                bubbles.current.push(nb); checkMatches(nb); updateAvailableColors();
                ballPos.current = { ...anchorPos.current }; ballVel.current = { x: 0, y: 0 };
                captureRequestRef.current = true;
                break;
            }
        }
        ballVel.current.x *= FRICTION; ballVel.current.y *= FRICTION;
        if (ballPos.current.y > canvas.height) { isFlying.current = false; ballPos.current = { ...anchorPos.current }; }
      }

      bubbles.current.forEach(b => {
          if (!b.active) return;
          const isTarget = aimTargetRef.current && Math.abs(b.x - aimTargetRef.current.x) < 5 && Math.abs(b.y - aimTargetRef.current.y) < 5;
          drawBubble(ctx, b.x, b.y, BUBBLE_RADIUS - 1, b.color, !!isTarget);
      });

      if ((aimTargetRef.current && !isFlying.current) || isAiThinkingRef.current) {
          ctx.save();
          const hc = isAiThinkingRef.current ? '#a8c7fa' : COLOR_CONFIG[selectedColorRef.current].hex; 
          ctx.beginPath(); ctx.moveTo(anchorPos.current.x, anchorPos.current.y);
          if (aimTargetRef.current) ctx.lineTo(aimTargetRef.current.x, aimTargetRef.current.y);
          else ctx.lineTo(anchorPos.current.x, anchorPos.current.y - 200);
          ctx.setLineDash([20, 15]); ctx.lineDashOffset = -(performance.now() / 15) % 30;
          ctx.strokeStyle = isAiThinkingRef.current ? 'rgba(168, 199, 250, 0.5)' : hc; ctx.lineWidth = 4; ctx.stroke();
          ctx.restore();
      }
      
      const bc = isPinching.current ? '#fdd835' : 'rgba(255,255,255,0.4)';
      if (!isFlying.current) {
        ctx.beginPath(); ctx.moveTo(anchorPos.current.x - 35, anchorPos.current.y - 10); ctx.lineTo(ballPos.current.x, ballPos.current.y);
        ctx.lineWidth = 5; ctx.strokeStyle = bc; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ballPos.current.x, ballPos.current.y); ctx.lineTo(anchorPos.current.x + 35, anchorPos.current.y - 10);
        ctx.lineWidth = 5; ctx.strokeStyle = bc; ctx.stroke();
      }
      drawBubble(ctx, ballPos.current.x, ballPos.current.y, BUBBLE_RADIUS, selectedColorRef.current);

      for (let i = particles.current.length - 1; i >= 0; i--) {
          const p = particles.current[i]; p.x += p.vx; p.y += p.vy; p.life -= 0.05;
          if (p.life <= 0) particles.current.splice(i, 1);
          else { ctx.globalAlpha = p.life; ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fillStyle = p.color; ctx.fill(); }
      }
      ctx.restore();

      if (captureRequestRef.current) {
        captureRequestRef.current = false;
        const off = document.createElement('canvas'); off.width = 480; off.height = 360;
        const octx = off.getContext('2d');
        if (octx) { octx.drawImage(canvas, 0, 0, off.width, off.height); performAiAnalysis(off.toDataURL("image/jpeg", 0.6)); }
      }
    });

    const camera = new window.Camera(video, {
      onFrame: async () => { if (videoRef.current) await hands.send({ image: videoRef.current }); },
      width: 1280, height: 720
    });
    
    camera.start().catch((e: any) => {
        setError("Camera Access Denied. Please ensure permissions are enabled and no other app is using the camera.");
    });
  };

  return (
    <div className="flex w-full h-screen bg-[#0a0a0a] overflow-hidden font-roboto text-[#e3e3e3]">
      {/* Mobile Block */}
      <div className="fixed inset-0 z-[100] bg-[#121212] flex flex-col items-center justify-center p-8 text-center md:hidden">
         <Monitor className="w-16 h-16 text-[#ef5350] mb-6 animate-pulse" />
         <h2 className="text-2xl font-bold text-[#e3e3e3] mb-4">Desktop View Required</h2>
         <p className="text-white/40 max-w-xs">AI Vision requires high performance and horizontal screen space.</p>
      </div>

      {/* Start Overlay */}
      {!hasStarted && (
          <div className="fixed inset-0 z-[60] bg-[#0a0a0a] flex flex-col items-center justify-center text-center">
              <div className="max-w-md w-full p-10 bg-white/5 backdrop-blur-3xl rounded-[40px] border border-white/10 shadow-2xl">
                  <div className="w-20 h-20 bg-[#42a5f5]/20 rounded-full flex items-center justify-center mx-auto mb-8">
                      <Zap className="w-10 h-10 text-[#42a5f5]" />
                  </div>
                  <h1 className="text-4xl font-black mb-4 tracking-tighter uppercase">TACTICAL SLINGSHOT</h1>
                  <p className="text-white/60 mb-10 text-sm leading-relaxed">Prepare for a strategic bubble shooter where Advanced AI acts as your tactical co-pilot. Requires camera access for AI Vision.</p>
                  
                  {error ? (
                      <div className="flex items-center gap-3 p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-xs text-left mb-6">
                          <AlertCircle className="w-5 h-5 shrink-0" />
                          <p>{error}</p>
                      </div>
                  ) : null}

                  <button 
                    onClick={startSystems}
                    className="group relative w-full py-4 bg-[#42a5f5] hover:bg-[#64b5f6] text-black font-black uppercase tracking-[0.2em] rounded-2xl transition-all duration-300 shadow-xl shadow-[#42a5f5]/20 flex items-center justify-center gap-3"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    Initialize Tactical System
                  </button>
                  <p className="mt-6 text-[10px] text-white/20 uppercase tracking-widest font-bold">Secure Local Vision Environment</p>
              </div>
          </div>
      )}

      {/* Game Area */}
      <div ref={gameContainerRef} className="flex-1 relative h-full overflow-hidden min-h-[600px]">
        <video ref={videoRef} className="absolute hidden" playsInline />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

        {loadingStatus && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0a] z-50">
                <div className="flex flex-col items-center">
                    <Loader2 className="w-12 h-12 text-[#42a5f5] animate-spin mb-6" />
                    <p className="text-[#e3e3e3] text-sm font-bold tracking-[0.3em] uppercase animate-pulse">{loadingStatus}</p>
                </div>
            </div>
        )}

        {isAiThinking && (
          <div className="absolute left-1/2 -translate-x-1/2 z-50 flex flex-col items-center justify-center pointer-events-none" style={{ bottom: '220px', transform: 'translate(-50%, 50%)' }}>
             <div className="w-[84px] h-[84px] rounded-full border-4 border-t-[#42a5f5] border-r-transparent border-b-transparent border-l-transparent animate-spin" />
             <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-[#42a5f5]/20 p-2 rounded-full backdrop-blur-md">
                <BrainCircuit className="w-6 h-6 text-[#42a5f5] animate-pulse" />
             </div>
             <p className="mt-8 text-[#42a5f5] font-black text-[10px] tracking-[0.3em] uppercase">Tactical Scan</p>
          </div>
        )}

        <div className="absolute top-6 left-6 z-40 flex flex-col gap-3">
            <div className="bg-black/60 backdrop-blur-xl p-5 rounded-[28px] border border-white/10 shadow-2xl flex items-center gap-4 min-w-[200px]">
                <div className="bg-[#42a5f5]/20 p-3 rounded-full"><Trophy className="w-6 h-6 text-[#42a5f5]" /></div>
                <div>
                    <p className="text-[10px] text-white/50 uppercase tracking-widest font-bold">Score</p>
                    <p className="text-3xl font-black text-white">{score.toLocaleString()}</p>
                </div>
            </div>
            <div className="bg-white/5 backdrop-blur-lg p-3 rounded-[20px] border border-white/5 flex items-center gap-3">
                <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold ml-2">Best:</p>
                <p className="text-sm font-bold text-[#ffd54f]">{highScore.toLocaleString()}</p>
            </div>
        </div>

        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40">
            <div className="bg-black/80 backdrop-blur-2xl px-8 py-5 rounded-[40px] border border-white/10 shadow-2xl flex items-center gap-5">
                {availableColors.length === 0 ? <p className="text-sm text-gray-500 uppercase tracking-widest">Wait for Respawn</p> : (
                    COLOR_KEYS.filter(c => availableColors.includes(c)).map(color => {
                        const isSelected = selectedColor === color, isRec = aiRecommendedColor === color, conf = COLOR_CONFIG[color];
                        return (
                            <button key={color} onClick={() => setSelectedColor(color)} className={`relative w-14 h-14 rounded-full transition-all duration-300 transform ${isSelected ? 'scale-125 z-10' : 'opacity-40 hover:opacity-100 hover:scale-110'}`} style={{ background: `radial-gradient(circle at 35% 35%, ${conf.hex}, ${adjustColor(conf.hex, -60)})`, boxShadow: isSelected ? `0 0 30px ${conf.hex}, inset 0 -4px 4px rgba(0,0,0,0.3)` : 'none' }}>
                                {isRec && <span className="absolute -top-1 -right-1 w-6 h-6 bg-white text-black text-[10px] font-black flex items-center justify-center rounded-full shadow-xl">!</span>}
                            </button>
                        )
                    })
                )}
            </div>
        </div>
      </div>

      {/* Side Panel */}
      <div className="w-[400px] bg-black/40 backdrop-blur-3xl border-l border-white/5 flex flex-col h-full overflow-hidden">
        <div className="p-6 border-b-4 transition-colors duration-500" style={{ backgroundColor: '#111', borderColor: aiRecommendedColor ? COLOR_CONFIG[aiRecommendedColor].hex : '#222' }}>
             <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                    <BrainCircuit className="w-6 h-6 text-[#42a5f5]" />
                    <h2 className="font-black text-xs tracking-[0.2em] uppercase text-white/80">Tactical Strategy</h2>
                </div>
                {isAiThinking && <Loader2 className="w-5 h-5 animate-spin text-white/30" />}
             </div>
             
             {!process.env.API_KEY ? (
                 <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-2xl flex gap-3">
                     <AlertCircle className="w-5 h-5 text-yellow-500 shrink-0" />
                     <p className="text-[10px] text-yellow-200 uppercase font-bold tracking-wider leading-relaxed">Strategy engine offline. Check environment.</p>
                 </div>
             ) : (
                <>
                    <p className="text-white text-lg font-bold leading-tight mb-4">{aiHint}</p>
                    {aiRationale && (
                        <div className="bg-white/5 p-4 rounded-2xl border border-white/5 flex gap-3">
                            <Lightbulb className="w-5 h-5 text-[#ffd54f] shrink-0" />
                            <p className="text-white/70 text-xs italic">{aiRationale}</p>
                        </div>
                    )}
                </>
             )}
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
            <div>
                <div className="flex items-center gap-2 mb-4 text-white/30 text-[10px] font-black uppercase tracking-[0.2em]"><Eye className="w-3 h-3" /> Visual Pipeline</div>
                <div className="rounded-[24px] overflow-hidden border border-white/10 bg-black aspect-video relative">
                    {debugInfo?.screenshotBase64 ? <img src={debugInfo.screenshotBase64} alt="Tactical Vision" className="w-full h-full object-cover" /> : <div className="h-full flex items-center justify-center text-white/10 italic text-xs">Waiting for tactical feed...</div>}
                </div>
            </div>

            <div>
                <div className="flex items-center gap-2 mb-4 text-white/30 text-[10px] font-black uppercase tracking-[0.2em]"><Terminal className="w-3 h-3" /> Metadata</div>
                <div className="grid grid-cols-2 gap-3">
                     <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                        <p className="text-[10px] text-white/30 mb-1 uppercase font-bold">Latency</p>
                        <div className="text-xl text-[#42a5f5] font-black font-mono">{debugInfo?.latency || 0}ms</div>
                     </div>
                     <div className="bg-white/5 p-4 rounded-2xl border border-white/5">
                        <p className="text-[10px] text-white/30 mb-1 uppercase font-bold">Timestamp</p>
                        <div className="text-xs text-white/60 font-mono mt-2">{debugInfo?.timestamp || '--:--'}</div>
                     </div>
                </div>
            </div>
        </div>
        
        <div className="p-6 bg-black/60 border-t border-white/5 text-center">
            <p className="text-[10px] text-white/20 font-black uppercase tracking-[0.3em]">Tactical Analysis Engine v1.0</p>
        </div>
      </div>
    </div>
  );
};

export default TacticalSlingshot;
