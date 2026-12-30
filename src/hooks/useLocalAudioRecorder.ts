import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildAudioKey,
  deleteLocalAudioRecording,
  loadLocalAudioRecording,
  saveLocalAudioRecording,
  type StoredAudioRecord,
} from '../services/storage/audioBlobDb';

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return '';
}

/**
 * 학생 사전 구두 동의 확인 후 1분 구두 면담 오디오를 브라우저 로컬 IndexedDB에만 저장·재생하는 훅
 */
export function useLocalAudioRecorder(
  sessionId: string,
  anonId: string,
  round: number,
  onCountChanged?: () => void
) {
  const [isRecording, setIsRecording] = useState(false);
  const [storedRecord, setStoredRecord] = useState<StoredAudioRecord | null>(null);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startTimeRef = useRef<number>(0);

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  // 대상 학생/회차 변경 시 저장된 로컬 녹음 로드
  useEffect(() => {
    let active = true;
    let createdUrl = '';

    loadLocalAudioRecording(sessionId, anonId, round).then((rec) => {
      if (!active) return;
      setStoredRecord(rec);
      if (rec) {
        createdUrl = URL.createObjectURL(rec.blob);
        setAudioUrl(createdUrl);
      } else {
        setAudioUrl('');
      }
    });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [sessionId, anonId, round]);

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setErrorMessage('현재 브라우저에서 로컬 오디오 녹음을 지원하지 않습니다.');
      return;
    }
    setErrorMessage('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      startTimeRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopTracks();
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: actualMime });
        const durationSec = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const record: StoredAudioRecord = {
          key: buildAudioKey(sessionId, anonId, round),
          sessionId,
          anonId,
          round,
          mimeType: actualMime,
          blob,
          durationSec,
          recordedAt: Date.now(),
        };
        await saveLocalAudioRecording(record);
        setStoredRecord(record);
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
        setIsRecording(false);
        onCountChanged?.();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      stopTracks();
      setErrorMessage(
        err instanceof Error ? `마이크 접근 실패: ${err.message}` : '마이크 권한을 허용해 주세요.'
      );
      setIsRecording(false);
    }
  }, [isSupported, sessionId, anonId, round, onCountChanged]);

  const deleteRecording = useCallback(async () => {
    await deleteLocalAudioRecording(sessionId, anonId, round);
    setStoredRecord(null);
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    onCountChanged?.();
  }, [sessionId, anonId, round, onCountChanged]);

  const downloadRecording = useCallback(() => {
    if (!storedRecord) return;
    const ext = storedRecord.mimeType.includes('mp4') ? 'm4a' : 'webm';
    const url = URL.createObjectURL(storedRecord.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${anonId}_${round}차면담녹음.${ext}`.replace(/\s+/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [storedRecord, anonId, round]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopTracks();
    };
  }, []);

  return {
    isSupported,
    isRecording,
    storedRecord,
    audioUrl,
    errorMessage,
    startRecording,
    stopRecording,
    deleteRecording,
    downloadRecording,
  };
}
