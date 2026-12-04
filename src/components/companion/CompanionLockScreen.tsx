import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import { emitTactileFeedback } from '../../lib/feedback';
import { isBiometricSupported, verifyBiometricCredential, verifyPin } from '../../lib/security';
import { AppBrandLogo } from '../AppBrandLogo';

interface CompanionLockScreenProps {
  pinHash: string;
  biometricEnabled: boolean;
  hapticsEnabled: boolean;
  audioClicksEnabled: boolean;
  onUnlock: () => void;
}

export const CompanionLockScreen: React.FC<CompanionLockScreenProps> = ({
  pinHash,
  biometricEnabled,
  hapticsEnabled,
  audioClicksEnabled,
  onUnlock,
}) => {
  const [entered, setEntered] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [verifyingBio, setVerifyingBio] = useState(false);

  useEffect(() => {
    isBiometricSupported().then(setBiometricAvailable);
  }, []);

  const handleDigit = async (digit: string) => {
    if (entered.length >= 6) return;
    emitTactileFeedback('tap', { hapticsEnabled, audioClicksEnabled });
    const next = entered + digit;
    setEntered(next);
    setErrorMsg('');

    if (pinHash && next.length >= 4) {
      const ok = await verifyPin(next, pinHash);
      if (ok) {
        emitTactileFeedback('unlock', { hapticsEnabled, audioClicksEnabled });
        setEntered('');
        onUnlock();
      } else if (next.length === 6) {
        emitTactileFeedback('error', { hapticsEnabled, audioClicksEnabled });
        setErrorMsg('Incorrect PIN. Try again.');
        setEntered('');
      }
    }
  };

  const handleSubmitPin = async () => {
    if (!pinHash) {
      onUnlock();
      return;
    }
    const ok = await verifyPin(entered, pinHash);
    if (ok) {
      emitTactileFeedback('unlock', { hapticsEnabled, audioClicksEnabled });
      setEntered('');
      onUnlock();
    } else {
      emitTactileFeedback('error', { hapticsEnabled, audioClicksEnabled });
      setErrorMsg('Incorrect PIN. Try again.');
      setEntered('');
    }
  };

  const handleBiometric = async () => {
    setVerifyingBio(true);
    setErrorMsg('');
    const res = await verifyBiometricCredential();
    setVerifyingBio(false);
    if (res.ok) {
      emitTactileFeedback('unlock', { hapticsEnabled, audioClicksEnabled });
      onUnlock();
    } else {
      emitTactileFeedback('error', { hapticsEnabled, audioClicksEnabled });
      setErrorMsg(res.message);
    }
  };

  return (
    <div className="absolute inset-0 z-50 bg-[#0B0C0E]/96 backdrop-blur-2xl flex flex-col items-center justify-between p-6 select-none">
      <div className="flex flex-col items-center text-center pt-4 space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-[#151719] border border-[#303439] flex items-center justify-center shadow-lg">
          <AppBrandLogo brand="nexus" size={28} />
        </div>
        <div className="flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[#AEB3B9] pt-1">
          <Lock size={12} />
          <span>Companion Locked</span>
        </div>
        <p className="text-xs text-[#777D84] max-w-[240px]">
          {pinHash
            ? 'Enter your companion PIN or use biometrics to unlock control dispatch.'
            : 'Biometric verification required to unlock.'}
        </p>
      </div>

      {/* PIN Dots */}
      <div className="flex flex-col items-center space-y-3 w-full max-w-[260px]">
        {pinHash && (
          <>
            <div className="flex items-center justify-center gap-3 h-8">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <span
                  key={idx}
                  className={`w-2.5 h-2.5 rounded-full transition-all ${
                    idx < entered.length
                      ? 'bg-[#FFFFFF] scale-110'
                      : idx < 4
                        ? 'bg-[#303439]'
                        : 'bg-[#202327]'
                  }`}
                />
              ))}
            </div>

            {errorMsg && (
              <p className="text-[11px] font-mono text-[#E5E7E9] bg-[#262A2E] px-3 py-1 rounded-md border border-[#45474A] text-center">
                {errorMsg}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2.5 w-full pt-1">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => handleDigit(n)}
                  className="nexus-keycap h-12 rounded-xl text-base font-mono font-semibold text-[#E5E7E9] active:scale-95"
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  emitTactileFeedback('tap', { hapticsEnabled, audioClicksEnabled });
                  setEntered((e) => e.slice(0, -1));
                }}
                aria-label="Backspace"
                className="nexus-keycap h-12 rounded-xl flex items-center justify-center text-[#AEB3B9] active:scale-95"
              >
                <Delete size={18} />
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                className="nexus-keycap h-12 rounded-xl text-base font-mono font-semibold text-[#E5E7E9] active:scale-95"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleSubmitPin}
                aria-label="Unlock with PIN"
                className="h-12 rounded-xl bg-[#FFFFFF] text-[#0B0C0E] font-mono text-xs font-semibold uppercase tracking-wider active:scale-95 flex items-center justify-center"
              >
                OK
              </button>
            </div>
          </>
        )}

        {!pinHash && errorMsg && (
          <p className="text-[11px] font-mono text-[#E5E7E9] bg-[#262A2E] px-3 py-1.5 rounded-md border border-[#45474A] text-center">
            {errorMsg}
          </p>
        )}
      </div>

      {/* Biometric Trigger */}
      <div className="w-full max-w-[260px] pb-2 space-y-2">
        {(biometricEnabled || !pinHash) && (
          <button
            type="button"
            disabled={verifyingBio}
            onClick={handleBiometric}
            className="w-full py-3 px-4 rounded-xl bg-[#202327] hover:bg-[#262A2E] border border-[#45474A] text-[#FFFFFF] text-xs font-mono uppercase tracking-wider font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
          >
            {verifyingBio ? <ShieldCheck size={16} /> : <Fingerprint size={16} />}
            <span>
              {verifyingBio
                ? 'Verifying...'
                : biometricAvailable
                  ? 'Unlock with Biometrics'
                  : 'Biometric Passkey Prompt'}
            </span>
          </button>
        )}
        {!pinHash && (
          <button
            type="button"
            onClick={onUnlock}
            className="w-full py-2 text-[11px] font-mono text-[#777D84] hover:text-[#E5E7E9] transition-colors"
          >
            Unlock (No PIN Configured)
          </button>
        )}
      </div>
    </div>
  );
};
