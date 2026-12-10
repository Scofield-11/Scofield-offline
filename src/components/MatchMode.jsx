import React, { useState, useEffect, useContext, useRef } from 'react';
import { VocabContext } from '../context/VocabContext';
import { toast } from 'react-toastify';
import LoadingSkeleton from './LoadingSkeleton';
import confetti from 'canvas-confetti';
import api from '../api/axiosConfig';
import SetSelector from './SetSelector';
import GameModeSelector from './GameModeSelector';
import { useReducedMotion } from 'framer-motion';
import AccessibleModal from './AccessibleModal';
import { dealMatchCards, dealMatchStages, splitMatchStages } from '../utils/matchStages';
import {
  Maximize2,
  Minimize2,
  Timer,
  Flame,
  Trophy,
  Gamepad2,
  FolderOpen,
  ArrowRight,
  ArrowLeft,
  X,
  BookOpen,
  Check,
  Compass,
} from 'lucide-react';

const boardCapacity = () => window.matchMedia('(max-width: 767px)').matches ? 4 : 8;

function MatchMode() {
  const { sets, setSets, loading, fetchSets } = useContext(VocabContext);
  const [selectedSetId, setSelectedSetId] = useState('');
  const [sizeChoice, setSizeChoice] = useState(6);
  const reducedMotion = useReducedMotion();

  const targetSets = React.useMemo(() => {
    if (!sets || sets.length === 0) return [];
    if (!selectedSetId) return [];
    const validSets = sets.filter(s => !s.title?.startsWith('_Thư mục:'));
    const idStr = String(selectedSetId);
    if (idStr.startsWith('multi_')) {
      const ids = idStr.replace('multi_', '').split(',').map(Number);
      return validSets.filter((s) => ids.includes(Number(s.id)));
    }
    if (idStr.startsWith('folder_')) {
      const folderName = idStr.substring(7);
      return validSets.filter(s => (s.folder_path || '🏠 Thư mục gốc') === folderName);
    }
    const targetSet = validSets.find(s => s.id == selectedSetId);
    return targetSet ? [targetSet] : [];
  }, [selectedSetId, sets]);

  const currentContentType = (targetSets.length > 0 && targetSets.every(s => s.type === 'kanji')) ? 'kanji' : 'vocab'; 
  const [gameMode, setGameMode] = useState('normal'); 
  const [kanjiMatchA, setKanjiMatchA] = useState('kanji');
  const [kanjiMatchB, setKanjiMatchB] = useState('meaning');
  const [isReversed, setIsReversed] = useState(false);
  
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lastMatchTime, setLastMatchTime] = useState(null);
  const [highScore, setHighScore] = useState(null);
  const [bestTime, setBestTime] = useState(null);
  
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef(null);
  
  const [showExitModal, setShowExitModal] = useState(false);
  const totalCardsCount = targetSets.reduce((sum, set) =>
    sum + (set.vocab_count ?? set.vocabularies?.length ?? 0), 0);
  const difficulty = sizeChoice === 'all' ? totalCardsCount : Math.min(sizeChoice, totalCardsCount);

  useEffect(() => { fetchSets(); }, [fetchSets]);

  useEffect(() => {
    setBestTime(localStorage.getItem(`matchBest_${selectedSetId}_${difficulty}_${currentContentType}`) || null);
    setHighScore(localStorage.getItem(`matchScore_${selectedSetId}_${currentContentType}`) || null);
  }, [selectedSetId, difficulty, currentContentType]);
  
  const [isStarted, setIsStarted] = useState(false);
  const [cards, setCards] = useState([]);
  const [selected, setSelected] = useState(null);
  const [matchedIds, setMatchedIds] = useState([]);
  const [errorCards, setErrorCards] = useState([]);
  const [stages, setStages] = useState([]);
  const [stageIndex, setStageIndex] = useState(0);
  const [completedPairs, setCompletedPairs] = useState(0);
  const [sessionSize, setSessionSize] = useState(0);
  const [stageNumber, setStageNumber] = useState(1);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [isFinished, setIsFinished] = useState(false);
  const [starting, setStarting] = useState(false);
  const poolRef = useRef([]);
  const launchRef = useRef(null);
  const stageCapacity = useRef(0);
  const stageComplete = cards.length > 0 && matchedIds.length * 2 === cards.length;

  useEffect(() => {
    setStarting(false);
    return () => { launchRef.current = null; };
  }, [selectedSetId, sizeChoice, gameMode, kanjiMatchA, kanjiMatchB, isReversed]);

  const vibrate = (pattern) => { if (navigator.vibrate) navigator.vibrate(pattern); };

  const hasFourFields = (() => {
    if (!selectedSetId) return true;
    if (currentContentType === 'kanji') return true;
    if (
      String(selectedSetId).includes('ja') ||
      String(selectedSetId).includes('zh') ||
      String(selectedSetId).includes('kanji')
    ) {
      return true;
    }
    if (targetSets.length > 0) {
      return targetSets.some(
        s =>
          s.language === 'ja' ||
          s.language === 'zh' ||
          s.type === 'kanji' ||
          (s.vocabularies && s.vocabularies.some(v => v.hanviet || v.hiragana))
      );
    }
    return false;
  })();

  const handleSwap = () => {
    if (hasFourFields) {
      setKanjiMatchA(kanjiMatchB);
      setKanjiMatchB(kanjiMatchA);
    } else {
      setIsReversed(!isReversed);
    }
  };

  const toggleFullscreen = () => {
    if (!isFullscreen) {
      const elem = containerRef.current;
      if (elem?.requestFullscreen) {
        elem.requestFullscreen().catch(() => setIsFullscreen(true));
      } else if (elem?.webkitRequestFullscreen) {
        elem.webkitRequestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen(true); 
      }
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => setIsFullscreen(false));
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
        setIsFullscreen(false);
      } else {
        setIsFullscreen(false);
      }
    }
  };

  useEffect(() => {
    const handleFs = () => setIsFullscreen(!!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener("fullscreenchange", handleFs);
    document.addEventListener("webkitfullscreenchange", handleFs);
    return () => {
      document.removeEventListener("fullscreenchange", handleFs);
      document.removeEventListener("webkitfullscreenchange", handleFs);
    };
  }, []);

  useEffect(() => {
    if (!isStarted || isFinished) return;
    const start = performance.now();
    const interval = setInterval(() => {
      const seconds = Math.floor((performance.now() - start) / 1000);
      setTimeElapsed(gameMode === 'challenge' ? Math.max(0, 60 - seconds) : seconds);
      if (gameMode === 'challenge' && seconds >= 60) setIsFinished(true);
    }, 1000);
    return () => clearInterval(interval);
  }, [isStarted, isFinished, gameMode]);

  useEffect(() => {
    if (!isStarted || !isFinished) return;
    setShowExitModal(false);
    if (!reducedMotion) confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
    vibrate([100, 50, 100, 50, 200]);
    if (gameMode === 'challenge') {
      const key = `matchScore_${selectedSetId}_${currentContentType}`;
      const record = localStorage.getItem(key);
      if (record === null || score > Number(record)) {
        localStorage.setItem(key, String(score));
        setHighScore(score);
        toast.success(`Điểm cao mới: ${score} điểm!`);
      }
    } else {
      const key = `matchBest_${selectedSetId}_${sessionSize}_${currentContentType}`;
      const record = localStorage.getItem(key);
      if (record === null || timeElapsed < Number(record)) {
        localStorage.setItem(key, String(timeElapsed));
        setBestTime(timeElapsed);
        toast.success(`Kỷ lục mới: ${timeElapsed} giây!`);
      }
    }
  }, [isStarted, isFinished, gameMode, score, timeElapsed, selectedSetId, sessionSize, currentContentType, reducedMotion]);

  useEffect(() => {
    if (!isStarted || isFinished || !stageComplete || showExitModal) return;
    const timer = setTimeout(() => {
      let nextIndex = stageIndex + 1;
      let nextStages = stages;
      const capacity = boardCapacity();
      if (nextIndex >= stages.length) {
        nextStages = dealMatchStages(poolRef.current, sessionSize, capacity);
        nextIndex = 0;
      } else if (capacity !== stageCapacity.current) {
        const remaining = stages.slice(nextIndex).flat();
        nextStages = [...stages.slice(0, nextIndex), ...splitMatchStages(remaining, capacity)];
      }
      stageCapacity.current = capacity;
      setStages(nextStages);
      setCompletedPairs(count => count + matchedIds.length);
      setStageNumber(number => number + 1);
      setStageIndex(nextIndex);
      setCards(dealMatchCards(nextStages[nextIndex]));
      setMatchedIds([]);
      setErrorCards([]);
    }, 300);
    return () => clearTimeout(timer);
  }, [isStarted, isFinished, stageComplete, showExitModal, stages, stageIndex, matchedIds.length, sessionSize]);

  useEffect(() => {
    if (!errorCards.length) return;
    const timer = setTimeout(() => setErrorCards([]), 320);
    return () => clearTimeout(timer);
  }, [errorCards]);

  const getCardTexts = (vocab) => {
    let faceA = currentContentType === 'kanji' ? kanjiMatchA : (hasFourFields ? (kanjiMatchA === 'kanji' ? 'word' : kanjiMatchA) : (isReversed ? 'meaning' : 'word'));
    let faceB = currentContentType === 'kanji' ? kanjiMatchB : (hasFourFields ? (kanjiMatchB === 'meaning' && kanjiMatchA === 'kanji' ? 'meaning' : (kanjiMatchB === 'kanji' ? 'word' : kanjiMatchB)) : (isReversed ? 'word' : 'meaning'));
    if (!vocab[faceA] && (faceA === 'hanviet' || faceA === 'hiragana')) faceA = 'word';
    if (!vocab[faceB] && (faceB === 'hanviet' || faceB === 'hiragana')) faceB = 'word';
    
    return [vocab[faceA] || "", vocab[faceB] || ""];
  };

  const startGame = async () => {
    if (starting || !targetSets.length) return;
    const launch = Symbol();
    launchRef.current = launch;
    setStarting(true);
    try {
      const fullSets = await Promise.all(targetSets.map(async (set) => {
        if (set.vocabularies?.length) return set;
        return (await api.get(`/sets/${set.id}`)).data;
      }));
      if (launch !== launchRef.current) return;
      setSets(prev => prev.map(set => fullSets.find(full => full.id === set.id) || set));
      const pool = fullSets.flatMap(set => (set.vocabularies || []).map(getCardTexts));
      if (pool.length < 2) return toast.warning('Học phần cần ít nhất 2 từ để ghép thẻ.');
      const count = sizeChoice === 'all' ? pool.length : Math.min(sizeChoice, pool.length);
      stageCapacity.current = boardCapacity();
      const nextStages = dealMatchStages(pool, count, stageCapacity.current);
      poolRef.current = pool;
      setStages(nextStages);
      setSessionSize(count);
      setStageIndex(0);
      setStageNumber(1);
      setCompletedPairs(0);
      setCards(dealMatchCards(nextStages[0]));
      setMatchedIds([]);
      setSelected(null);
      setErrorCards([]);
      setTimeElapsed(gameMode === 'challenge' ? 60 : 0);
      setScore(0);
      setCombo(0);
      setLastMatchTime(null);
      setIsFinished(false);
      setIsStarted(true);
      if (!isStarted) setIsFullscreen(true);
    } catch {
      if (launch === launchRef.current) toast.error('Không tải được học phần. Vui lòng thử lại.');
    } finally {
      if (launch === launchRef.current) setStarting(false);
    }
  };

  const leaveGame = () => {
    launchRef.current = null;
    setStarting(false);
    setShowExitModal(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
    setIsFullscreen(false);
    setIsStarted(false);
  };

  const handleCardClick = (card) => {
    if (stageComplete || isFinished || showExitModal || matchedIds.includes(card.pair)) return;
    vibrate(20);
    setErrorCards([]);
    if (!selected) {
      setSelected(card);
      return;
    }
    setSelected(null);
    if (selected.id === card.id) return;
    if (selected.pair !== card.pair) {
      setCombo(0);
      setErrorCards([selected.id, card.id]);
      vibrate([60, 40, 60]);
      return;
    }
    vibrate(50);
    const now = Date.now();
    const nextCombo = lastMatchTime !== null && now - lastMatchTime < 2500 ? combo + 1 : 1;
    setCombo(nextCombo);
    setLastMatchTime(now);
    setScore(value => value + 10 * nextCombo);
    setMatchedIds(previous => [...previous, card.pair]);
    if (gameMode === 'normal' && completedPairs + matchedIds.length + 1 === sessionSize) {
      setIsFinished(true);
    }
  };

  const currentSetDisplayTitle = React.useMemo(() => {
    const idStr = String(selectedSetId);
    if (idStr === 'lang_ja' || idStr === 'all_ja') return 'Tất cả tiếng Nhật';
    if (idStr === 'lang_zh' || idStr === 'all_zh') return 'Tất cả tiếng Trung';
    if (idStr === 'lang_en' || idStr === 'all_en') return 'Tất cả tiếng Anh';
    if (idStr === 'lang_kanji' || idStr === 'all_kanji') return 'Tất cả Kanji';
    if (idStr.startsWith('folder_')) return idStr.substring(7);
    if (targetSets.length === 1) return targetSets[0].title || 'Học phần không tên';
    if (targetSets.length > 1) return `${targetSets.length} học phần đã chọn`;
    return 'Chưa chọn học phần';
  }, [selectedSetId, targetSets]);

  const isZh =
    String(selectedSetId).includes('zh') ||
    (targetSets.length > 0 && targetSets.every((s) => s.language === 'zh'));
  const wordLabel = isZh ? 'Chữ Hán' : 'Từ';
  const readingLabel = isZh ? 'Pinyin' : 'Phiên âm';

  const currentMatchRuleText = React.useMemo(() => {
    if (hasFourFields) {
      const map = isZh
        ? { kanji: 'Chữ Hán', word: 'Chữ Hán', hanviet: 'Hán Việt', hiragana: 'Pinyin', meaning: 'Ý nghĩa' }
        : { kanji: 'Từ vựng', word: 'Từ vựng', hanviet: 'Hán Việt', hiragana: 'Phiên âm', meaning: 'Ý nghĩa' };
      const a = map[kanjiMatchA] || 'Từ';
      const b = map[kanjiMatchB] || 'Nghĩa';
      return `${a} ↔ ${b}`;
    }
    return isReversed ? 'Nghĩa ↔ Từ' : 'Từ ↔ Nghĩa';
  }, [hasFourFields, isZh, kanjiMatchA, kanjiMatchB, isReversed]);

  if (loading) return <LoadingSkeleton />;

  if (!isStarted) {
    return (
      <div className="test-lobby-container">
        {/* Tiêu đề trang tối giản */}
        <div className="test-lobby-header">
          <h2 className="test-lobby-title">Đấu Trường Ghép Thẻ Phản Xạ</h2>
        </div>

        {/* Bố cục 2 Cột Studio (Max-width 980px) */}
        <div className="test-lobby-layout">
          {/* CỘT TRÁI (7/12): CẤU HÌNH ĐẤU TRƯỜNG */}
          <div className="test-lobby-config-col">
            {/* Card 1: Chế độ chơi */}
            <div className="test-lobby-card">
              <div className="test-lobby-card-title">Chế độ thi đấu</div>
              <div className="gms-grid gms-grid-2">
                <button
                  type="button"
                  className={`gms-card ${gameMode === 'normal' ? 'gms-card--active' : ''}`}
                  onClick={() => setGameMode('normal')}
                >
                  <div className="gms-card-icon icon-badge icon-badge-sky">
                    <Timer size={18} strokeWidth={2.2} />
                  </div>
                  <div className="gms-card-content">
                    <span className="gms-card-title">Tính giờ</span>
                    <span className="gms-card-desc">Ghép hết các cặp nhanh nhất</span>
                  </div>
                  {gameMode === 'normal' && (
                    <div className="gms-card-check" aria-hidden="true">
                      <Check size={11} strokeWidth={3} />
                    </div>
                  )}
                </button>

                <button
                  type="button"
                  className={`gms-card ${gameMode === 'challenge' ? 'gms-card--active' : ''}`}
                  onClick={() => setGameMode('challenge')}
                >
                  <div className="gms-card-icon icon-badge icon-badge-amber">
                    <Flame size={18} strokeWidth={2.2} />
                  </div>
                  <div className="gms-card-content">
                    <span className="gms-card-title">Thử thách 60s</span>
                    <span className="gms-card-desc">Đua điểm & chuỗi Combo</span>
                  </div>
                  {gameMode === 'challenge' && (
                    <div className="gms-card-check" aria-hidden="true">
                      <Check size={11} strokeWidth={3} />
                    </div>
                  )}
                </button>
              </div>
            </div>

            {/* Card 2: Chọn học phần */}
            <div className="test-lobby-card">
              <div className="test-lobby-card-title">Học phần thi đấu</div>
              <SetSelector
                sets={sets}
                selectedSetId={selectedSetId}
                setSelectedSetId={setSelectedSetId}
              />
            </div>

            {/* Card 3: Luật ghép thẻ */}
            <div className="test-lobby-card">
              <GameModeSelector
                hasFourFields={hasFourFields}
                currentContentType={currentContentType}
                currentLanguage={isZh ? 'zh' : 'ja'}
                kanjiFront={kanjiMatchA}
                setKanjiFront={setKanjiMatchA}
                kanjiBack={kanjiMatchB}
                setKanjiBack={setKanjiMatchB}
                isReversed={isReversed}
                setIsReversed={setIsReversed}
                onSwap={handleSwap}
                sectionLabel="Luật ghép thẻ"
                presets={[
                  {
                    id: 'classic',
                    iconType: 'languages',
                    badgeClass: 'icon-badge-indigo',
                    label: `${wordLabel} ↔ Nghĩa`,
                    getDesc: (f, b) =>
                      f === 'meaning' && (b === 'word' || b === 'kanji')
                        ? `Nghĩa ↔ ${wordLabel}`
                        : `${wordLabel} ↔ Nghĩa`,
                    frontKey: (type) => (type === 'kanji' ? 'kanji' : 'word'),
                    backKey: () => 'meaning',
                    isActive: (f, b, type) => {
                      const w = type === 'kanji' ? 'kanji' : 'word';
                      return (
                        ((f === w || f === 'kanji' || f === 'word') && b === 'meaning') ||
                        (f === 'meaning' && (b === w || b === 'kanji' || b === 'word'))
                      );
                    },
                  },
                  {
                    id: 'speed',
                    iconType: 'forward',
                    badgeClass: 'icon-badge-amber',
                    label: `${wordLabel} ↔ ${readingLabel}`,
                    getDesc: (f, b) =>
                      f === 'hiragana' && (b === 'word' || b === 'kanji')
                        ? `${readingLabel} ↔ ${wordLabel}`
                        : `${wordLabel} ↔ ${readingLabel}`,
                    frontKey: (type) => (type === 'kanji' ? 'kanji' : 'word'),
                    backKey: () => 'hiragana',
                    isActive: (f, b, type) => {
                      const w = type === 'kanji' ? 'kanji' : 'word';
                      return (
                        ((f === w || f === 'kanji' || f === 'word') && b === 'hiragana') ||
                        (f === 'hiragana' && (b === w || b === 'kanji' || b === 'word'))
                      );
                    },
                  },
                  {
                    id: 'hanviet',
                    iconType: 'hanviet',
                    badgeClass: 'icon-badge-rose',
                    label: 'Hán Việt',
                    getDesc: (f, b) =>
                      f === 'meaning' && b === 'hanviet' ? 'Nghĩa ↔ Hán Việt' : 'Hán Việt ↔ Nghĩa',
                    frontKey: () => 'hanviet',
                    backKey: () => 'meaning',
                    isActive: (f, b) =>
                      (f === 'hanviet' && b === 'meaning') || (f === 'meaning' && b === 'hanviet'),
                  },
                  {
                    id: 'listening',
                    iconType: 'listening',
                    badgeClass: 'icon-badge-emerald',
                    label: `${readingLabel} ↔ Nghĩa`,
                    getDesc: (f, b) =>
                      f === 'meaning' && b === 'hiragana'
                        ? `Nghĩa ↔ ${readingLabel}`
                        : `${readingLabel} ↔ Nghĩa`,
                    frontKey: () => 'hiragana',
                    backKey: () => 'meaning',
                    isActive: (f, b) =>
                      (f === 'hiragana' && b === 'meaning') || (f === 'meaning' && b === 'hiragana'),
                  },
                ]}
                twoFieldPresets={[
                  {
                    id: 'forward',
                    iconType: 'forward',
                    badgeClass: 'icon-badge-indigo',
                    label: 'Xuôi',
                    description: 'Từ ↔ Nghĩa',
                    reversedValue: false,
                  },
                  {
                    id: 'backward',
                    iconType: 'backward',
                    badgeClass: 'icon-badge-amber',
                    label: 'Ngược',
                    description: 'Nghĩa ↔ Từ',
                    reversedValue: true,
                  },
                ]}
              />
            </div>

            {/* Card 4: Số cặp thẻ */}
            <div className="test-lobby-card">
              <div className="test-lobby-card-title d-flex justify-content-between align-items-center">
                <span>Quy mô bàn đấu</span>
                <span className="text-secondary fw-normal">
                  Tổng thẻ: <strong className="text-primary">{difficulty * 2}</strong> ô
                </span>
              </div>
              <div className="test-lobby-pills-row">
                {[4, 6, 8, 10].map((num) => (
                  <button
                    key={num}
                    type="button"
                    className={`test-lobby-pill ${sizeChoice === num && num <= totalCardsCount ? 'active' : ''}`}
                    disabled={num > totalCardsCount}
                    aria-pressed={sizeChoice === num && num <= totalCardsCount}
                    onClick={() => setSizeChoice(num)}
                  >
                    {num} cặp ({num * 2} thẻ)
                  </button>
                ))}
                <button type="button" className={`test-lobby-pill ${sizeChoice === 'all' || sizeChoice > totalCardsCount ? 'active' : ''}`}
                  disabled={totalCardsCount < 2} aria-pressed={sizeChoice === 'all' || sizeChoice > totalCardsCount}
                  onClick={() => setSizeChoice('all')}>Tất cả ({totalCardsCount} cặp)</button>
              </div>
            </div>
          </div>

          {/* CỘT PHẢI (5/12, Sticky): TẤM VÉ ĐẤU TRƯỜNG PHẢN XẠ */}
          <div className="test-lobby-ticket-col">
            <div className="test-lobby-hero-card">
              {/* Chữ Hán chìm '速' (Tốc - Tốc độ) */}
              <div className="test-lobby-watermark-kanji" aria-hidden="true">
                速
              </div>

              <div className="test-lobby-hero-content">
                {/* Header */}
                <div className="test-lobby-hero-header">
                  <span className="test-lobby-hero-title">Tấm vé đấu trường phản xạ</span>
                  <span
                    className="badge bg-secondary-subtle text-secondary"
                    style={{ fontSize: '0.68rem', fontWeight: 600 }}
                  >
                    Speed Arena
                  </span>
                </div>

                {/* Khối Kỷ lục nổi bật */}
                <div className="test-lobby-count-hero-block">
                  <div className="test-lobby-hero-count-label d-flex align-items-center gap-1.5">
                    <Trophy size={14} strokeWidth={2.4} className="text-warning" />
                    <span>
                      {gameMode === 'normal' ? 'Kỷ lục thời gian' : 'Kỷ lục điểm số cao nhất'}
                    </span>
                  </div>
                  <div className="d-flex align-items-baseline">
                    <span className="test-lobby-hero-count-number">
                      {gameMode === 'normal'
                        ? bestTime !== null
                          ? `${bestTime}s`
                          : '--'
                        : highScore !== null
                        ? `${highScore}`
                        : '--'}
                    </span>
                    <span className="test-lobby-hero-count-unit">
                      {gameMode === 'normal'
                        ? 'giây nhanh nhất'
                        : 'điểm tích lũy'}
                    </span>
                  </div>
                  <div className="test-lobby-progress-track">
                    <div
                      className="test-lobby-progress-fill"
                      style={{
                        width:
                          gameMode === 'normal'
                            ? bestTime !== null
                              ? '100%'
                              : '0%'
                            : highScore !== null
                            ? '100%'
                            : '0%',
                      }}
                    />
                  </div>
                  <div className="test-lobby-progress-sublabel">
                    {gameMode === 'normal'
                      ? `Bàn đấu ${difficulty} cặp (${difficulty * 2} thẻ lật)`
                      : 'Chế độ sinh tồn 60 giây'}
                  </div>
                </div>

                {/* Danh sách thông số dạng elevated box */}
                <div className="test-lobby-params-list">
                  <div className="test-lobby-param-item">
                    <div className="test-lobby-param-icon">
                      <BookOpen size={16} strokeWidth={2.2} />
                    </div>
                    <div className="test-lobby-param-details">
                      <div className="test-lobby-param-label">Học phần</div>
                      <div className="test-lobby-param-value" title={currentSetDisplayTitle}>
                        {currentSetDisplayTitle}
                      </div>
                    </div>
                  </div>

                  <div className="test-lobby-param-item">
                    <div className="test-lobby-param-icon">
                      {gameMode === 'normal' ? (
                        <Timer size={16} strokeWidth={2.2} />
                      ) : (
                        <Flame size={16} strokeWidth={2.2} />
                      )}
                    </div>
                    <div className="test-lobby-param-details">
                      <div className="test-lobby-param-label">Chế độ chơi</div>
                      <div className="test-lobby-param-value">
                        {gameMode === 'normal' ? 'Tính giờ phản xạ' : 'Thử thách 60 giây'}
                      </div>
                    </div>
                  </div>

                  <div className="test-lobby-param-item">
                    <div className="test-lobby-param-icon">
                      <Gamepad2 size={16} strokeWidth={2.2} />
                    </div>
                    <div className="test-lobby-param-details">
                      <div className="test-lobby-param-label">Quy mô bàn đấu</div>
                      <div className="test-lobby-param-value">
                        {difficulty * 2} thẻ ({difficulty} cặp)
                      </div>
                    </div>
                  </div>

                  <div className="test-lobby-param-item">
                    <div className="test-lobby-param-icon">
                      <Compass size={16} strokeWidth={2.2} />
                    </div>
                    <div className="test-lobby-param-details">
                      <div className="test-lobby-param-label">Luật ghép thẻ</div>
                      <div className="test-lobby-param-value" title={currentMatchRuleText}>
                        {currentMatchRuleText}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Nút CTA lớn */}
                {!selectedSetId ? (
                  <button
                    type="button"
                    className="test-lobby-cta-btn"
                    onClick={() => window.dispatchEvent(new CustomEvent('scofield-open-set-selector'))}
                  >
                    <FolderOpen size={18} strokeWidth={2.2} />
                    <span>Chọn học phần để bắt đầu</span>
                    <ArrowRight size={18} strokeWidth={2.4} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="test-lobby-cta-btn"
                    onClick={startGame}
                    disabled={starting || totalCardsCount < 2}
                  >
                    <Gamepad2 size={18} strokeWidth={2.2} />
                    <span>Bắt đầu ván đấu</span>
                    <ArrowRight size={18} strokeWidth={2.4} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`match-arena ${isFullscreen ? 'match-arena-fullscreen' : ''}`} ref={containerRef}>
      {showExitModal && !isFinished && (
        <AccessibleModal title="Thoát ván đấu?" onClose={() => setShowExitModal(false)}>
          <p>Tiến trình và điểm của ván đang chơi sẽ bị hủy.</p>
          <div className="d-flex gap-3">
            <button className="btn btn-danger btn-touch flex-fill" onClick={leaveGame}>Thoát luôn</button>
            <button className="btn btn-light btn-touch flex-fill" onClick={() => setShowExitModal(false)}>Tiếp tục</button>
          </div>
        </AccessibleModal>
      )}
      <div className="match-arena-content">
        <header className="match-toolbar">
          <button className="btn-icon-soft chip-slate" onClick={toggleFullscreen} title="Toàn màn hình" aria-pressed={isFullscreen}>
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <div className="match-progress">
            <strong role="status">Màn {stageNumber}{gameMode === 'normal' && `/${stages.length}`}</strong>
            <span>{completedPairs + matchedIds.length}{gameMode === 'normal' && `/${sessionSize}`} cặp</span>
          </div>
          <span className="match-clock" aria-label={gameMode === 'challenge' ? 'Thời gian còn lại' : 'Thời gian'}>
            <Timer size={16} aria-hidden="true" /> {timeElapsed}s
          </span>
          <button className="btn btn-mobile-chip chip-slate" onClick={isFinished ? leaveGame : () => setShowExitModal(true)}>
            <ArrowLeft size={14} /> Thoát
          </button>
        </header>
        {gameMode === 'challenge' && <div className="match-score">
          <span>Điểm <strong>{score}</strong></span>
          {combo > 1 && <span><Flame size={15} aria-hidden="true" /> Combo ×{combo}</span>}
        </div>}

        {isFinished ? (
          <div
            className="match-result card shadow-sm border-0 rounded-4 mx-auto text-center"
            style={{
              maxWidth: '600px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--surface-border)',
            }}
          >
            <div className="d-flex justify-content-center mb-3">
              <div
                className="d-flex align-items-center justify-content-center rounded-circle"
                style={{
                  width: '76px',
                  height: '76px',
                  background: 'rgba(234, 179, 8, 0.15)',
                  border: '1px solid rgba(234, 179, 8, 0.3)',
                }}
              >
                <Trophy size={40} strokeWidth={2.4} className="text-warning" />
              </div>
            </div>
            <h2 className="text-success fw-bold mb-2">Tuyệt vời! Hoàn thành!</h2>
            {gameMode === 'normal' ? (
              <p className="fs-5 text-muted mb-4">
                Bạn đã hoàn thành trong <strong style={{ color: 'var(--text-main)' }}>{timeElapsed} giây</strong>.
              </p>
            ) : (
              <p className="fs-5 text-muted mb-4">
                Tổng điểm của bạn: <strong className="text-danger fs-3">{score}</strong>
              </p>
            )}
            <button
              className={`btn btn-touch mt-2 fw-bold w-100 py-3 ${
                gameMode === 'challenge' ? 'btn-danger text-white' : 'btn-primary'
              }`}
              onClick={startGame} disabled={starting}
            >
              Chơi lại
            </button>
          </div>
        ) : (
          <div className="match-board" key={stageNumber} aria-label={`Thẻ màn ${stageNumber}`}
            aria-busy={stageComplete}>
            {cards.map((card) => {
              const isSelected = selected?.id === card.id;
              const matched = matchedIds.includes(card.pair);
              const error = errorCards.includes(card.id);
              return (
                <button key={card.id} type="button" className="match-card-ratio"
                  aria-pressed={isSelected} disabled={matched || stageComplete}
                  data-matched={matched} data-error={error}
                  title={card.text} onClick={() => handleCardClick(card)}>
                  <span className="match-card-text">{card.text}</span>
                  {isSelected && <Check className="match-card-mark" size={16} aria-hidden="true" />}
                  {error && <X className="match-card-mark" size={16} aria-label="Chưa khớp" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default MatchMode;
