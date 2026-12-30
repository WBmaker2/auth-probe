import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudentDisplayPayload } from '../types/authProbe';

const CHANNEL_NAME = 'authprobe-student-display';
const STORAGE_FALLBACK_KEY = 'authprobe_student_display_payload';

/**
 * 교사용 창 → 학생 보조 모니터/창 실시간 동기화 브로드캐스터
 * 교사용 루브릭·예상 답변·내부 유사도 경고는 페이로드 타입 단계에서 원천 차단합니다.
 */
export function useStudentDisplayBroadcaster() {
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      channelRef.current = new BroadcastChannel(CHANNEL_NAME);
    }
    return () => {
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, []);

  const broadcast = useCallback((payload: StudentDisplayPayload) => {
    try {
      channelRef.current?.postMessage(payload);
    } catch {
      // ignore closed channel
    }
    try {
      window.localStorage.setItem(STORAGE_FALLBACK_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota error
    }
  }, []);

  const openExternalStudentWindow = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'student-display');
    window.open(url.toString(), 'authprobe-student-window', 'noopener,width=1024,height=768');
  }, []);

  return { broadcast, openExternalStudentWindow };
}

/**
 * 학생 보조 모니터/창 (?view=student-display)에서 교사 창의 질문·타이머를 실시간 수신합니다.
 */
export function useStudentDisplayReceiver(): StudentDisplayPayload | null {
  const [payload, setPayload] = useState<StudentDisplayPayload | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = window.localStorage.getItem(STORAGE_FALLBACK_KEY);
      return saved ? (JSON.parse(saved) as StudentDisplayPayload) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<StudentDisplayPayload>) => {
        if (event.data?.type === 'SYNC_STUDENT_DISPLAY') {
          setPayload(event.data);
        }
      };
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_FALLBACK_KEY && event.newValue) {
        try {
          const next = JSON.parse(event.newValue) as StudentDisplayPayload;
          if (next?.type === 'SYNC_STUDENT_DISPLAY') {
            setPayload(next);
          }
        } catch {
          // ignore malformed payload
        }
      }
    };

    window.addEventListener('storage', onStorage);
    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return payload;
}
