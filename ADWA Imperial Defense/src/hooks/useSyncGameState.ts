import { useState, useEffect } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';

export function useGameState() {
  const [coins, setCoins] = useState(0);
  const [weaponLevels, setWeaponLevels] = useState<number[]>([1, 1, 1, 0]);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (user) {
        const unsubStore = onSnapshot(doc(db, 'users', user.uid, 'upgrades', 'weapons'), (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            setCoins(data.coins || 0);
            setWeaponLevels([...(data.weaponLevels || []), 1, 1, 1, 0].slice(0, 4));
          }
          setIsReady(true);
        }, (error) => {
          console.error("Firestore sync error:", error);
        });

        return () => unsubStore();
      } else {
        setCoins(0);
        setWeaponLevels([1, 1, 1, 0]);
        setIsReady(true);
      }
    });

    return () => unsubAuth();
  }, []);

  return { coins, weaponLevels, isReady, setCoins, setWeaponLevels };
}
