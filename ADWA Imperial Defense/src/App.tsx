/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { useEffect, useState, useRef } from 'react';
import { Target, Zap, Crosshair, Swords, Wallet, ChevronUp } from 'lucide-react';
import PhaserGame from './components/PhaserGame';
import { auth, db } from './firebase';
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, onSnapshot, getDocFromServer } from 'firebase/firestore';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const WEAPON_CONFIGS = {
  'IMPERIAL RIFLE': {
    index: 0,
    icon: Target,
    color: 'text-yellow-500',
    bgColor: 'bg-yellow-500/10',
    borderColor: 'border-yellow-500/50',
    description: 'Precision Combat',
    costFn: (lvl: number) => lvl * 100
  },
  'MAXIM GUN': {
    index: 1,
    icon: Zap,
    color: 'text-orange-500',
    bgColor: 'bg-orange-500/10',
    borderColor: 'border-orange-500/50',
    description: 'Rapid Suppression',
    costFn: (lvl: number) => lvl * 200
  },
  'MOUNTAIN ARTILLERY': {
    index: 2,
    icon: Crosshair,
    color: 'text-red-500',
    bgColor: 'bg-red-500/10',
    borderColor: 'border-red-500/50',
    description: 'Heavy Demolition',
    costFn: (lvl: number) => lvl * 300
  },
  'GRENADE LAUNCHER': {
    index: 3,
    icon: Crosshair,
    color: 'text-green-500',
    bgColor: 'bg-green-500/10',
    borderColor: 'border-green-500/50',
    description: 'Medium Area Splash',
    costFn: (lvl: number) => lvl === 0 ? 500 : lvl * 250
  }
};

function HealthBar({ health }: { health: number }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="relative w-64 h-8 bg-stone-900 border-2 border-yellow-600/50 shadow-2xl p-1 overflow-hidden group">
        {/* Tibeb Embroidery Background Pattern */}
        <div className="absolute inset-0 opacity-20 pointer-events-none" 
             style={{ 
               backgroundImage: `repeating-linear-gradient(45deg, #078930 0px, #078930 2px, transparent 2px, transparent 8px), 
                                 repeating-linear-gradient(-45deg, #da121a 0px, #da121a 2px, transparent 2px, transparent 8px)` 
             }} 
        />
        
        {/* The Actual Health Fill with Embroidery Style */}
        <div 
          className="h-full relative transition-all duration-500 ease-out flex overflow-hidden shadow-[inset_0_0_10px_rgba(0,0,0,0.5)]"
          style={{ width: `${health}%` }}
        >
          {/* Tri-color segments mimicking flag colors often seen in embroidery */}
          <div className="h-full w-full bg-gradient-to-r from-red-600 via-yellow-500 to-green-600 relative">
             {/* Geometric Cross/Stitch Pattern Overlay on the fill */}
             <div className="absolute inset-0 opacity-40 mix-blend-overlay"
                  style={{ 
                    backgroundImage: `radial-gradient(circle at 10px 10px, white 1px, transparent 0)`,
                    backgroundSize: '20px 20px'
                  }} 
             />
          </div>
          
          {/* Animated Glow on the edge */}
          <div className="absolute top-0 right-0 h-full w-2 bg-white blur-[4px] opacity-50" />
        </div>

        {/* Decorative Embroidery Borders (Crosses at ends) */}
        <div className="absolute top-0 left-0 bottom-0 w-1 bg-yellow-500" />
        <div className="absolute top-0 right-0 bottom-0 w-1 bg-yellow-500" />
      </div>
      <div className="flex justify-between items-center px-1">
        <span className="text-yellow-500/70 text-[9px] font-black tracking-[0.3em] uppercase">Vitality of Kings</span>
        <span className="text-white font-black text-xs tabular-nums">{health}%</span>
      </div>
    </div>
  );
}

function HUD({ score, health, wave, currentWeapon }: { 
  score: number; 
  health: number; 
  wave: number;
  waveProgress: number;
  currentWeapon: string;
}) {
  const config = WEAPON_CONFIGS[currentWeapon as keyof typeof WEAPON_CONFIGS] || WEAPON_CONFIGS['IMPERIAL RIFLE'];
  const Icon = config.icon;

  return (
    <>
      {/* Top Left - Health & Score */}
      <div className="absolute top-6 left-6 z-20 pointer-events-none flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 bg-red-700 border-2 border-yellow-500 flex items-center justify-center font-black text-yellow-500 shadow-[0_0_20px_rgba(185,28,28,0.4)] relative">
            <Swords size={28} />
            <div className="absolute -top-1 -left-1 w-3 h-3 bg-yellow-500 rotate-45 border border-black" />
            <div className="absolute -top-1 -right-1 w-3 h-3 bg-yellow-500 rotate-45 border border-black" />
            <div className="absolute -bottom-1 -left-1 w-3 h-3 bg-yellow-500 rotate-45 border border-black" />
            <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-yellow-500 rotate-45 border border-black" />
          </div>
          <HealthBar health={health} />
        </div>
        <div className="flex flex-col">
          <div className="text-white/40 text-[10px] font-bold tracking-[0.4em] uppercase mb-1 drop-shadow-sm">Imperial Score</div>
          <div className="text-white text-5xl font-black tracking-tighter tabular-nums drop-shadow-[0_2px_15px_rgba(0,0,0,0.8)]">
            {score.toLocaleString().padStart(7, '0')}
          </div>
        </div>
      </div>

      {/* Top Right - Wave Info */}
      <div className="absolute top-6 right-6 z-20 pointer-events-none text-right">
        <div className="text-yellow-500 text-2xl font-black tracking-tighter italic uppercase">
          BATTLE WAVE {wave}
        </div>
        <div className="text-white/40 text-[10px] font-bold tracking-[0.2em] mt-1 uppercase">Imperial Defense</div>
      </div>

      {/* Bottom Right - Weapon Indicator */}
      <div className="absolute bottom-6 right-6 z-20 pointer-events-none flex flex-col items-end gap-2">
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className={`text-sm font-black tracking-widest uppercase transition-colors duration-300 ${config.color}`}>
              {currentWeapon}
            </div>
            <div className="text-white/40 text-[9px] font-bold uppercase tracking-widest">
              {config.description}
            </div>
          </div>
          <div className={`w-16 h-16 border-2 flex items-center justify-center p-2 backdrop-blur-sm transition-all duration-300 ${config.borderColor} ${config.bgColor}`}>
             <div className={`w-full h-full border relative overflow-hidden flex items-center justify-center ${config.borderColor}`}>
                <div className={`absolute inset-0 animate-pulse ${config.bgColor.replace('10', '20')}`} />
                <Icon className={`${config.color}`} size={28} strokeWidth={2.5} />
             </div>
          </div>
        </div>
        <div className="text-stone-500 text-[9px] font-bold uppercase tracking-[0.3em]">
          '1' TO CYCLE • SPACE TO FIRE
        </div>
      </div>
    </>
  );
}

export default function App() {
  const [gameState, setGameState] = useState<'menu' | 'playing' | 'gameover' | 'upgrades' | 'store'>('menu');
  const [score, setScore] = useState(0);
  const [health, setHealth] = useState(100);
  const [wave, setWave] = useState(1);
  const [waveProgress, setWaveProgress] = useState(0);
  const [currentWeapon, setCurrentWeapon] = useState('IMPERIAL RIFLE');
  const [gameId, setGameId] = useState(0);

  const [user, setUser] = useState<User | null>(null);
  const [coins, setCoins] = useState(0);
  const [weaponLevels, setWeaponLevels] = useState([1, 1, 1, 0]);
  const [ownedWeapons, setOwnedWeapons] = useState<string[]>(['IMPERIAL RIFLE']);
  const [equippedWeapon, setEquippedWeapon] = useState<string>('IMPERIAL RIFLE');
  const [isDataLoaded, setIsDataLoaded] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        const docRef = doc(db, 'users', u.uid, 'upgrades', 'weapons');
        try {
          const docSnap = await getDocFromServer(docRef);
          if (docSnap.exists()) {
            const data = docSnap.data();
            setWeaponLevels([...(data.weaponLevels || []), 1, 1, 1, 0].slice(0, 4));
            setCoins(data.coins || 0);
            setOwnedWeapons(data.ownedWeapons || ['IMPERIAL RIFLE']);
            setEquippedWeapon(data.equippedWeapon || 'IMPERIAL RIFLE');
          } else {
            await setDoc(docRef, {
              userId: u.uid,
              weaponLevels: [1, 1, 1, 0],
              coins: 0,
              ownedWeapons: ['IMPERIAL RIFLE'],
              equippedWeapon: 'IMPERIAL RIFLE',
              updatedAt: serverTimestamp()
            });
            setWeaponLevels([1, 1, 1, 0]);
            setCoins(0);
            setOwnedWeapons(['IMPERIAL RIFLE']);
            setEquippedWeapon('IMPERIAL RIFLE');
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `users/${u.uid}/upgrades/weapons`);
        }
        
        const unsubDoc = onSnapshot(docRef, (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setWeaponLevels([...(data.weaponLevels || []), 1, 1, 1, 0].slice(0, 4));
            setCoins(data.coins || 0);
            setOwnedWeapons(data.ownedWeapons || ['IMPERIAL RIFLE']);
            setEquippedWeapon(data.equippedWeapon || 'IMPERIAL RIFLE');
          }
        }, (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${u.uid}/upgrades/weapons`);
        });
        setIsDataLoaded(true);
        return () => unsubDoc();
      } else {
        setWeaponLevels([1, 1, 1, 0]);
        setCoins(0);
        setOwnedWeapons(['IMPERIAL RIFLE']);
        setEquippedWeapon('IMPERIAL RIFLE');
        setIsDataLoaded(true);
      }
    });

    return () => unsubAuth();
  }, []);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (e: any) {
      if (e.code === 'auth/cancelled-popup-request' || e.code === 'auth/popup-closed-by-user') {
        console.log('Login popup closed by user.');
      } else {
        console.error('Firebase Auth Error:', e);
      }
    }
  };

  const syncCoinsToDb = async (newCoins: number) => {
    setCoins(newCoins);
    if (user) {
      const docRef = doc(db, 'users', user.uid, 'upgrades', 'weapons');
      try {
        await updateDoc(docRef, { coins: newCoins, updatedAt: serverTimestamp() });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/upgrades/weapons`);
      }
    }
  };

  useEffect(() => {
    const handleBuyWeapon = async (e: any) => {
      const { id, price } = e.detail;
      setCoins(prevCoins => {
        const newCoins = prevCoins - price;
        setOwnedWeapons(prevOwned => {
          const newOwned = [...prevOwned, id];
          if (user) {
            updateDoc(doc(db, 'users', user.uid, 'upgrades', 'weapons'), {
              coins: newCoins,
              ownedWeapons: newOwned,
              updatedAt: serverTimestamp()
            }).catch(console.error);
          }
          return newOwned;
        });
        return newCoins;
      });
    };

    const handleEquipWeapon = async (e: any) => {
      const { id } = e.detail;
      setEquippedWeapon(id);
      if (user) {
        updateDoc(doc(db, 'users', user.uid, 'upgrades', 'weapons'), {
          equippedWeapon: id,
          updatedAt: serverTimestamp()
        }).catch(console.error);
      }
    };

    const handleQuitGame = () => {
      setGameState('menu');
    };

    const handleStoreClose = () => {
      setGameState('menu');
    };

    window.addEventListener('BUY_WEAPON', handleBuyWeapon);
    window.addEventListener('EQUIP_WEAPON', handleEquipWeapon);
    window.addEventListener('QUIT_GAME', handleQuitGame);
    window.addEventListener('STORE_CLOSE', handleStoreClose);

    return () => {
      window.removeEventListener('BUY_WEAPON', handleBuyWeapon);
      window.removeEventListener('EQUIP_WEAPON', handleEquipWeapon);
      window.removeEventListener('QUIT_GAME', handleQuitGame);
      window.removeEventListener('STORE_CLOSE', handleStoreClose);
    };
  }, [user]);

  const handleCoinCollected = () => {
    syncCoinsToDb(coins + 10);
  };

  const buyUpgrade = async (weaponKey: string) => {
    const config = WEAPON_CONFIGS[weaponKey as keyof typeof WEAPON_CONFIGS];
    const lvl = weaponLevels[config.index];
    const cost = config.costFn(lvl);
    if (coins >= cost) {
      const newLevels = [...weaponLevels];
      newLevels[config.index] = lvl + 1;
      const newCoins = coins - cost;
      setWeaponLevels(newLevels);
      setCoins(newCoins);
      if (user) {
        const docRef = doc(db, 'users', user.uid, 'upgrades', 'weapons');
        try {
          await updateDoc(docRef, {
            weaponLevels: newLevels,
            coins: newCoins,
            updatedAt: serverTimestamp()
          });
        } catch (error) {
           handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/upgrades/weapons`);
        }
      }
    }
  };

  const startGame = () => {
    setGameState('playing');
    setScore(0);
    setHealth(100);
    setWave(1);
    setWaveProgress(0);
    setGameId(prev => prev + 1);
  };

  const handleGameOver = (finalScore: number) => {
    setScore(finalScore);
    setGameState('gameover');
  };

  if (!isDataLoaded) {
    return <div className="w-screen h-screen bg-black flex items-center justify-center text-yellow-500 font-bold">LOADING ARSENAL...</div>;
  }

  return (
    <div className="w-screen h-screen bg-[#0a0500] relative overflow-hidden font-sans select-none text-white">
      {/* Atmospheric Overlay */}
      <div className="absolute inset-0 z-10 pointer-events-none opacity-30 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(0,0,0,0.8)_100%)]" />

      {/* Top Bar for Auth & Coins */}
      <div className="absolute top-4 right-4 z-50 flex items-center gap-6">
        <div className="flex items-center gap-2 text-yellow-500 font-black">
           <Wallet size={20} />
           <span className="tabular-nums text-xl drop-shadow-md">{coins} THALERS</span>
        </div>
        {!user ? (
          <button onClick={handleLogin} className="px-4 py-1.5 border border-yellow-500/50 text-yellow-500 text-xs font-black uppercase hover:bg-yellow-500/20">
            Sign In to Save
          </button>
        ) : (
          <div className="text-yellow-500/60 text-xs font-bold uppercase truncate max-w-[150px]">
            {user.email}
          </div>
        )}
      </div>

      {/* Game Canvas Container */}
      <div className={`absolute inset-0 transition-opacity duration-1000 ${gameState === 'playing' || gameState === 'store' ? 'opacity-100' : 'opacity-40'}`}>
        {(gameState === 'playing' || gameState === 'store' || gameState === 'gameover') && (
          <PhaserGame 
            mode={gameState === 'store' ? 'store' : 'playing'}
            coins={coins}
            ownedWeapons={ownedWeapons}
            equippedWeapon={equippedWeapon}
            initialWeaponLevels={weaponLevels}
            onScoreUpdate={setScore} 
            onHealthUpdate={setHealth}
            onGameOver={handleGameOver}
            onWaveUpdate={(w, p) => { setWave(w); setWaveProgress(p); }}
            onWeaponChange={setCurrentWeapon}
            onCoinCollected={handleCoinCollected}
          />
        )}
      </div>

      {/* UI Overlay */}
      {gameState === 'playing' && (
        <HUD 
          score={score} 
          health={health} 
          wave={wave} 
          waveProgress={waveProgress}
          currentWeapon={currentWeapon}
        />
      )}

      {/* Main Menu */}
      {gameState === 'menu' && (
        <div className="absolute inset-0 bg-black/40 flex flex-col items-center justify-center z-30 p-4 backdrop-blur-md">
          <div className="max-w-2xl w-full text-center space-y-12">
            <div className="space-y-4">
              <div className="inline-block px-4 py-1 border border-yellow-500/50 text-yellow-500 text-[11px] font-black tracking-[0.6em] uppercase bg-black/50">
                1896 // IMPERIAL DEFENSE
              </div>
              <h1 className="text-8xl md:text-9xl font-black text-transparent bg-clip-text bg-gradient-to-b from-yellow-100 via-yellow-600 to-red-900 tracking-tighter drop-shadow-[0_10px_40px_rgba(234,179,8,0.3)]">
                ADWA
              </h1>
              <p className="text-yellow-500/60 text-lg font-bold tracking-[0.4em] uppercase italic">The Imperial Swarm</p>
            </div>
            
            <div className="grid grid-cols-3 gap-8 border-y border-yellow-500/10 py-10">
              <div className="space-y-2">
                <div className="text-yellow-500 text-lg font-black tracking-widest italic">VALOR</div>
                <p className="text-stone-400 text-[10px] leading-tight font-bold uppercase">Empower the Resistance</p>
              </div>
              <div className="space-y-2">
                <div className="text-yellow-500 text-lg font-black tracking-widest italic">STEEL</div>
                <p className="text-stone-400 text-[10px] leading-tight font-bold uppercase">Advanced Artillery</p>
              </div>
              <div className="space-y-2">
                <div className="text-yellow-500 text-lg font-black tracking-widest italic">SOVEREIGN</div>
                <p className="text-stone-400 text-[10px] leading-tight font-bold uppercase">Absolute Victory</p>
              </div>
            </div>

            <div className="flex flex-col items-center gap-6">
              <div className="flex gap-4">
                <button
                  onClick={startGame}
                  className="group relative px-10 py-5 bg-red-700 hover:bg-red-600 text-yellow-500 border-2 border-yellow-500/50 text-xl font-black rounded-sm transform transition-all duration-300 hover:scale-105 active:scale-95 shadow-[0_20px_60px_-10px_rgba(185,28,28,0.5)] uppercase tracking-[0.3em]"
                >
                  <span className="relative z-10">Defend</span>
                </button>
                <button
                  onClick={() => setGameState('store')}
                  className="group relative px-6 py-5 bg-stone-900 hover:bg-stone-800 text-yellow-500 border-2 border-yellow-500/50 text-xl font-black rounded-sm transform transition-all duration-300 shadow-[0_10px_30px_-5px_rgba(234,179,8,0.2)] uppercase tracking-[0.3em]"
                >
                  <span className="relative z-10">Store</span>
                </button>
                <button
                  onClick={() => setGameState('upgrades')}
                  className="group relative px-6 py-5 bg-stone-900 hover:bg-stone-800 text-yellow-500 border-2 border-yellow-500/50 text-xl font-black rounded-sm transform transition-all duration-300 shadow-[0_10px_30px_-5px_rgba(234,179,8,0.2)] uppercase tracking-[0.3em]"
                >
                  <span className="relative z-10">Arsenal</span>
                </button>
              </div>
              <div className="text-white/40 text-[11px] font-black uppercase tracking-[0.4em] flex gap-6 mt-4">
                <span>WASD: COMMAND</span>
                <span className="text-yellow-500">•</span>
                <span>SPACE: STRIKE</span>
                <span className="text-yellow-500">•</span>
                <span>ESC: PAUSE</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgrades Menu */}
      {gameState === 'upgrades' && (
        <div className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center z-40 p-10 backdrop-blur-xl">
           <div className="max-w-4xl w-full flex flex-col gap-10">
              <div className="flex justify-between items-end border-b border-yellow-500/30 pb-6">
                 <div>
                    <h2 className="text-5xl font-black text-yellow-500 tracking-tighter uppercase italic">Imperial Arsenal</h2>
                    <p className="text-stone-400 font-bold uppercase tracking-[0.3em] text-sm mt-2">Permanent Weapon Enhancements</p>
                 </div>
                 <div className="text-right">
                    <div className="text-stone-400 text-xs font-bold uppercase tracking-widest">Available Funds</div>
                    <div className="text-4xl text-yellow-500 font-black tracking-tighter">{coins} Thalers</div>
                 </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                 {Object.entries(WEAPON_CONFIGS).map(([key, config]) => {
                    const Icon = config.icon;
                    const lvl = weaponLevels[config.index];
                    const cost = config.costFn(lvl);
                    const canAfford = coins >= cost;
                    
                    return (
                       <div key={key} className={`border-2 ${config.borderColor} bg-stone-900/50 p-6 flex flex-col gap-6 relative overflow-hidden group`}>
                          <div className={`absolute -right-10 -top-10 opacity-10 blur-xl w-40 h-40 rounded-full ${config.bgColor}`} />
                          
                          <div className="flex justify-between items-start relative z-10">
                             <div className={`p-3 ${config.bgColor} ${config.borderColor} border`}>
                                <Icon className={config.color} size={32} />
                             </div>
                             <div className="bg-stone-800 px-3 py-1 text-sm font-black text-stone-300">
                                {lvl === 0 ? 'LOCKED' : `LVL ${lvl}`}
                             </div>
                          </div>
                          
                          <div className="relative z-10">
                             <h3 className={`text-xl font-black uppercase tracking-widest ${config.color}`}>{key}</h3>
                             <p className="text-stone-400 text-xs font-bold uppercase tracking-wider h-10 mt-1">{config.description}</p>
                          </div>

                          <div className="mt-auto relative z-10">
                             <button
                               onClick={() => buyUpgrade(key)}
                               disabled={!canAfford}
                               className={`w-full py-4 text-sm font-black uppercase tracking-[0.2em] transition-all flex items-center justify-center gap-2
                                 ${canAfford 
                                    ? `bg-stone-800 hover:bg-stone-700 text-white border border-${config.borderColor}` 
                                    : 'bg-stone-900 border border-stone-800 text-stone-600 cursor-not-allowed'}`}
                             >
                               <ChevronUp size={16} /> 
                               {lvl === 0 ? 'Unlock' : 'Upgrade'} • {cost} T
                             </button>
                          </div>
                       </div>
                    );
                 })}
              </div>

              <div className="pt-10 flex justify-center">
                 <button onClick={() => setGameState('menu')} className="text-stone-500 hover:text-white font-bold uppercase tracking-[0.3em] underline underline-offset-8 transition-colors">
                    Return to Field
                 </button>
              </div>
           </div>
        </div>
      )}

      {/* Game Over Screen */}
      {gameState === 'gameover' && (
        <div className="absolute inset-0 bg-black/95 flex flex-col items-center justify-center z-40 p-4">
          <div className="text-center space-y-16 max-w-sm">
            <div className="space-y-6">
              <div className="text-red-600 text-sm font-black tracking-[0.5em] uppercase">Resistance Broken</div>
              <h2 className="text-7xl font-black text-transparent bg-clip-text bg-gradient-to-b from-stone-200 to-stone-600 italic tracking-tighter">
                DEFEAT
              </h2>
            </div>
            
            <div className="space-y-3">
              <div className="text-stone-500 text-[11px] font-black uppercase tracking-widest">Imperial Valor Score</div>
              <div className="text-7xl font-black text-yellow-600 tabular-nums drop-shadow-[0_0_20px_rgba(234,179,8,0.2)]">
                {score.toLocaleString()}
              </div>
            </div>

            <button
              onClick={startGame}
              className="w-full py-6 border-2 border-red-700 text-red-600 text-xl font-black uppercase tracking-[0.3em] hover:bg-red-700 hover:text-yellow-500 transition-all duration-300"
            >
              Revenge of Adwa
            </button>
            <button
              onClick={() => setGameState('menu')}
              className="w-full py-6 mt-4 border border-stone-800 text-stone-500 text-sm font-black uppercase tracking-[0.3em] hover:text-white transition-all duration-300"
            >
              Return to Core
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

