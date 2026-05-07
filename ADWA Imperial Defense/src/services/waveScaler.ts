import { GoogleGenAI } from '@google/genai';

// Initialize the Gemini client (depends on environment variables)
const ai = new GoogleGenAI({ apiKey: (import.meta as any).env.VITE_GEMINI_API_KEY || '' });

interface SwarmConfig {
  spawnRate: number; // Enemies per second
  speedMultiplier: number; // Speed scale
  enemyHealth: number; 
}

/**
 * Dynamically adjusts swarm settings based on player's wealth and upgrade status.
 */
export async function generateSwarmConfig(currentGold: number, upgradeLevelSum: number, waveNumber: number): Promise<SwarmConfig> {
  const prompt = `
    You are an AI game director balancing a wave-based top-down swarm shooter.
    The player is at wave ${waveNumber}, has ${currentGold} gold, and total weapon upgrade level ${upgradeLevelSum}.
    
    Calculate the next wave's difficulty.
    Respond ONLY with a JSON object matching this schema:
    {
      "spawnRate": number,       // enemies per second (e.g. 2.0 to 15.0)
      "speedMultiplier": number, // multiplier for base enemy speed (e.g. 1.0 to 3.0)
      "enemyHealth": number      // base health per enemy (e.g. 50 to 500)
    }
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    
    return {
      spawnRate: parsed.spawnRate || 3.0,
      speedMultiplier: parsed.speedMultiplier || 1.1,
      enemyHealth: parsed.enemyHealth || 100,
    };
  } catch (error) {
    console.error("Gemini AI director failed, using fallback metrics:", error);
    // Fallback scaling if the AI call fails or is rate-limited
    return {
      spawnRate: 2 + waveNumber * 0.5,
      speedMultiplier: 1 + waveNumber * 0.1,
      enemyHealth: 50 + waveNumber * 20
    };
  }
}
