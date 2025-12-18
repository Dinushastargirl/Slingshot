
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GoogleGenAI, Type } from "@google/genai";
import { StrategicHint, AiResponse, DebugInfo } from "../types";

const MODEL_NAME = "gemini-3-flash-preview";

export interface TargetCandidate {
  id: string;
  color: string;
  size: number;
  row: number;
  col: number;
  pointsPerBubble: number;
  description: string;
}

const getApiKey = () => {
  try {
    return typeof process !== 'undefined' ? process.env?.API_KEY : null;
  } catch {
    return null;
  }
};

export const getStrategicHint = async (
  imageBase64: string,
  validTargets: TargetCandidate[],
  dangerRow: number
): Promise<AiResponse> => {
  const startTime = performance.now();
  const apiKey = getApiKey();
  
  // Default debug info container
  const debug: DebugInfo = {
    latency: 0,
    screenshotBase64: imageBase64,
    promptContext: "",
    rawResponse: "",
    timestamp: new Date().toLocaleTimeString()
  };

  if (!apiKey) {
    return {
        hint: { message: "Strategy engine configuration missing." },
        debug: { ...debug, error: "API Key Unavailable" }
    };
  }

  // Initialize Client just-in-time
  const ai = new GoogleGenAI({ apiKey });

  // Local Heuristic Fallback
  const getBestLocalTarget = (msg: string = "Target detected via local sensors."): StrategicHint => {
    if (validTargets.length > 0) {
        const best = [...validTargets].sort((a,b) => {
            const scoreA = a.size * a.pointsPerBubble;
            const scoreB = b.size * b.pointsPerBubble;
            return (scoreB - scoreA) || (a.row - b.row);
        })[0];
        
        return {
            message: `Manual Override: Targeting ${best.color.toUpperCase()}`,
            rationale: "Selected based on highest potential cluster score available locally.",
            targetRow: best.row,
            targetCol: best.col,
            recommendedColor: best.color as any
        };
    }
    return { message: msg, rationale: "No valid clusters found to target." };
  };

  const hasDirectTargets = validTargets.length > 0;
  const targetListStr = hasDirectTargets 
    ? validTargets.map(t => 
        `- OPTION: Select ${t.color.toUpperCase()} (${t.pointsPerBubble} pts) -> Target [R${t.row}, C${t.col}]. Cluster Size: ${t.size}.`
      ).join("\n")
    : "NO MATCHES AVAILABLE. Suggest a color to set up a future combo.";
  
  debug.promptContext = targetListStr;

  const prompt = `
    You are a strategic gaming AI for a Bubble Shooter game.
    Analyze the visual board state and choose the absolute best color and target for the player.
    Prioritize high-value colors (Orange/Purple) or clearing large clusters.
    If bubbles are near the bottom (Danger Level High), prioritize clearing the lowest bubbles.

    ### MOVES
    ${targetListStr}

    ### OUTPUT FORMAT
    Return RAW JSON only.
    {
      "message": "Operational directive",
      "rationale": "One sentence rationale",
      "recommendedColor": "red|blue|green|yellow|purple|orange",
      "targetRow": integer,
      "targetCol": integer
    }
  `;

  try {
    const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg);base64,/, "");

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: {
        parts: [
            { text: prompt },
            { 
              inlineData: {
                mimeType: "image/png",
                data: cleanBase64
              } 
            }
        ]
      },
      config: {
        maxOutputTokens: 1024,
        temperature: 0.1,
        responseMimeType: "application/json"
      }
    });

    const endTime = performance.now();
    debug.latency = Math.round(endTime - startTime);
    
    let text = response.text || "{}";
    debug.rawResponse = text;
    
    try {
        const json = JSON.parse(text);
        debug.parsedResponse = json;
        
        const r = Number(json.targetRow);
        const c = Number(json.targetCol);
        
        if (!isNaN(r) && !isNaN(c) && json.recommendedColor) {
            return {
                hint: {
                    message: json.message || "Strategic shot calculated.",
                    rationale: json.rationale,
                    targetRow: r,
                    targetCol: c,
                    recommendedColor: json.recommendedColor.toLowerCase()
                },
                debug
            };
        }
        return {
            hint: getBestLocalTarget(),
            debug: { ...debug, error: "AI response schema mismatch" }
        };

    } catch (e: any) {
        return {
            hint: getBestLocalTarget(),
            debug: { ...debug, error: `JSON Parse: ${e.message}` }
        };
    }
  } catch (error: any) {
    const endTime = performance.now();
    debug.latency = Math.round(endTime - startTime);
    return {
        hint: getBestLocalTarget(),
        debug: { ...debug, error: error.message || "Tactical Engine Error" }
    };
  }
};
