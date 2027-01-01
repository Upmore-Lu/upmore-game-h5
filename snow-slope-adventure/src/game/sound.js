// 游戏独立音效工具 支持用户手势解锁 切后台重建恢复与静音开关本地持久化

const GAME_SOUND_MUTE_KEY = 'upmore-game-snow-slope-adventure-mute'; // 2048 独立静音开关存储键
const MAX_PENDING_SOUNDS = 8; // 上下文恢复期间最多暂存的音效数量
const RESUME_TIMEOUT_MS = 600; // 单次恢复等待上限 超时后下次真实手势重建上下文
const GESTURE_RESUME_THROTTLE_MS = 180; // 手势内重复派发恢复的节流间隔
let shared_audio_ctx = null; // 共享音频上下文
let shared_resume_promise = null; // 正在恢复音频上下文的 Promise
let shared_resume_gesture = false; // 当前恢复尝试是否发生在用户手势内
let shared_resume_start_time = 0; // 当前恢复尝试开始时间
let audio_recovery_bound = false; // 是否已绑定后台恢复事件
let pending_tones = []; // 上下文恢复期间暂存的合成音
let pending_noises = []; // 上下文恢复期间暂存的噪声音效
let needs_recreate = false; // 切后台或恢复超时后标记 下次真实手势重建音频上下文(iOS WebKit 后台后可能假 running 或 interrupted)

/**
 * @Description 读取游戏静音状态
 * @returns {Boolean} 是否静音
 */
export function is_game_sound_muted() {
    try {
        return localStorage.getItem(GAME_SOUND_MUTE_KEY) === '1';
    } catch (error) {
        return false;
    }
}

/**
 * @Description 写入游戏静音状态
 * @param {Boolean} muted 是否静音
 */
export function set_game_sound_muted(muted) {
    try {
        localStorage.setItem(GAME_SOUND_MUTE_KEY, muted ? '1' : '0');
    } catch (error) {
        // 存储不可用时忽略
    }
    if( muted ) {
        pending_tones = [];
        pending_noises = [];
    }
}

/**
 * @Description 获取当前性能时间戳
 * @returns {Number} 毫秒
 */
function now_ms() {
    try {
        if( typeof performance !== 'undefined' && typeof performance.now === 'function' ) {
            return performance.now();
        }
    } catch (error) {
        // 忽略
    }
    return Date.now();
}

/**
 * @Description 创建共享音频上下文并绑定状态监听与恢复事件
 * @returns {AudioContext|null} 音频上下文
 */
function create_audio_context() {
    try {
        let AC = window.AudioContext || window.webkitAudioContext;
        if( !AC ) return null;
        let ac = new AC();
        ac.onstatechange = function() {
            if( ac === shared_audio_ctx && ac.state === 'running' ) {
                needs_recreate = false;
                flush_pending_sounds(ac);
            }
        };
        shared_audio_ctx = ac;
        shared_resume_promise = null;
        shared_resume_gesture = false;
        shared_resume_start_time = 0;
        needs_recreate = false;
        bind_audio_recovery_events();
        return ac;
    } catch (error) {
        shared_audio_ctx = null;
        return null;
    }
}

/**
 * @Description 关闭并清空旧音频上下文(不改变静音开关与暂存音效)
 */
function close_audio_context() {
    let ac = shared_audio_ctx;
    shared_audio_ctx = null;
    shared_resume_promise = null;
    shared_resume_gesture = false;
    shared_resume_start_time = 0;
    if( !ac ) return;
    try { ac.onstatechange = null; } catch (error) { /* 忽略 */ }
    try {
        if( ac.state !== 'closed' && typeof ac.close === 'function' ) {
            let result = ac.close();
            if( result && typeof result.catch === 'function' ) result.catch(function() {});
        }
    } catch (error) {
        // 忽略关闭异常
    }
}

/**
 * @Description 重建音频上下文并在手势内立即尝试恢复(iOS 后台后旧上下文可能静音或中断)
 * @returns {AudioContext|null} 新音频上下文
 */
function recreate_audio_context() {
    close_audio_context();
    let ac = create_audio_context();
    if( ac ) {
        start_resume(ac, true, true);
    }
    return ac;
}

/**
 * @Description 绑定切后台返回与用户手势时的音频恢复监听
 */
function bind_audio_recovery_events() {
    if( audio_recovery_bound || typeof window === 'undefined' || typeof document === 'undefined' ) return;
    audio_recovery_bound = true;
    let mark_stale = function() {
        // 进入后台/切出时标记旧上下文 返回后的首次真实手势直接重建 避免 iOS 假 running 或 resume 挂起
        needs_recreate = true;
    };
    let try_soft_recover = function() {
        if( is_game_sound_muted() || needs_recreate ) return;
        let ac = shared_audio_ctx;
        if( !ac || ac.state === 'closed' ) return;
        if( ac.state === 'running' ) {
            flush_pending_sounds(ac);
            return;
        }
        start_resume(ac, false, false);
    };
    let gesture_recover = function() {
        if( is_game_sound_muted() ) return;
        recover_on_gesture();
    };
    document.addEventListener('visibilitychange', function() {
        if( document.hidden ) {
            mark_stale();
        } else {
            try_soft_recover();
        }
    });
    window.addEventListener('pagehide', mark_stale);
    window.addEventListener('pageshow', function(event) {
        if( event && event.persisted ) mark_stale();
        try_soft_recover();
    });
    window.addEventListener('blur', mark_stale);
    window.addEventListener('focus', try_soft_recover);
    document.addEventListener('pointerdown', gesture_recover, true);
    document.addEventListener('touchstart', gesture_recover, { capture: true, passive: true });
    document.addEventListener('touchend', gesture_recover, { capture: true, passive: true });
    document.addEventListener('keydown', gesture_recover, true);
}

/**
 * @Description 在用户手势内恢复音频上下文 必要时重建上下文并直接发起 resume
 * @returns {AudioContext|null} 音频上下文
 */
function recover_on_gesture() {
    if( is_game_sound_muted() ) return null;
    let ac = shared_audio_ctx;
    if( needs_recreate || !ac || ac.state === 'closed' || ac.state === 'interrupted' ) {
        ac = recreate_audio_context();
        if( ac && ac.state === 'running' ) flush_pending_sounds(ac);
        return ac;
    }
    if( ac.state === 'running' ) {
        if( pending_tones.length > 0 || pending_noises.length > 0 ) flush_pending_sounds(ac);
        return ac;
    }
    // 非运行态直接在手势调用栈里重新 resume 不被旧 pending Promise 阻塞
    start_resume(ac, true, true);
    return ac;
}

/**
 * @Description 发起一次音频上下文恢复 同步调用 resume 并用超时兜底 .then 链卡死
 * @param {AudioContext} ac 音频上下文
 * @param {Boolean} from_gesture 是否在用户手势内发起
 * @param {Boolean} force 是否忽略节流重新发起
 * @returns {Promise<AudioContext|null>} 恢复后的音频上下文
 */
function start_resume(ac, from_gesture, force) {
    if( !ac || is_game_sound_muted() ) return Promise.resolve(null);
    let start_now = now_ms();
    if( !force && shared_resume_promise ) {
        if( !from_gesture ) return shared_resume_promise;
        if( shared_resume_gesture && start_now - shared_resume_start_time < GESTURE_RESUME_THROTTLE_MS ) {
            return shared_resume_promise;
        }
    }
    let current = ac;
    let raw_result = null;
    try {
        raw_result = typeof current.resume === 'function' ? current.resume() : null;
    } catch (error) {
        raw_result = null;
    }
    shared_resume_gesture = !!from_gesture;
    shared_resume_start_time = start_now;
    let timer = null;
    let timeout_promise = new Promise(function(resolve) {
        timer = setTimeout(function() { resolve('timeout'); }, RESUME_TIMEOUT_MS);
    });
    let raw_promise = Promise.resolve(raw_result).catch(function() { return null; });
    let my_promise = Promise.race([raw_promise, timeout_promise]).then(function(result) {
        if( timer ) {
            clearTimeout(timer);
            timer = null;
        }
        if( shared_resume_promise === my_promise ) {
            shared_resume_promise = null;
            shared_resume_gesture = false;
            shared_resume_start_time = 0;
        }
        if( current !== shared_audio_ctx ) return null;
        if( current.state === 'running' ) {
            needs_recreate = false;
            flush_pending_sounds(current);
            return current;
        }
        // 恢复超时或未进入运行态 下次手势直接重建上下文
        needs_recreate = true;
        return null;
    }).catch(function() {
        if( timer ) clearTimeout(timer);
        if( shared_resume_promise === my_promise ) {
            shared_resume_promise = null;
            shared_resume_gesture = false;
            shared_resume_start_time = 0;
        }
        return null;
    });
    shared_resume_promise = my_promise;
    return my_promise;
}

/**
 * @Description 在用户手势中解锁音频上下文(移动端必须由手势触发播放)
 * @returns {AudioContext|null} 音频上下文
 */
export function unlock_game_audio() {
    if( is_game_sound_muted() ) return null;
    try {
        return recover_on_gesture();
    } catch (error) {
        return null;
    }
}

/**
 * @Description 补播音频恢复期间暂存的音效
 * @param {AudioContext} ac 音频上下文
 */
function flush_pending_sounds(ac) {
    if( !ac || ac.state !== 'running' ) return;
    if( is_game_sound_muted() ) {
        pending_tones = [];
        pending_noises = [];
        return;
    }
    let tones = pending_tones;
    let noises = pending_noises;
    pending_tones = [];
    pending_noises = [];
    for( let i = 0; i < tones.length; i ++ ) {
        let item = tones[i];
        start_tone(ac, item[0], item[1], item[2], item[3], item[4], item[5]);
    }
    for( let j = 0; j < noises.length; j ++ ) {
        let item = noises[j];
        start_noise(ac, item[0], item[1]);
    }
}

/**
 * @Description 在运行中的上下文里合成一个音
 */
function start_tone(ac, freq, dur, type, vol, slide_to, delay) {
    try {
        let start = ac.currentTime + (delay || 0);
        let osc = ac.createOscillator();
        let gain = ac.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, start);
        if( slide_to ) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide_to), start + dur);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(vol || 0.04, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(start);
        osc.stop(start + dur + 0.03);
    } catch (error) {
        // 忽略音频节点异常
    }
}

/**
 * @Description 在运行中的上下文里播放噪声音效
 */
function start_noise(ac, dur, vol) {
    try {
        let frame_count = Math.floor(ac.sampleRate * dur);
        let buffer = ac.createBuffer(1, frame_count, ac.sampleRate);
        let data = buffer.getChannelData(0);
        for( let i = 0; i < frame_count; i ++ ) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / frame_count);
        }
        let source = ac.createBufferSource();
        let gain = ac.createGain();
        source.buffer = buffer;
        gain.gain.setValueAtTime(vol || 0.05, ac.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
        source.connect(gain);
        gain.connect(ac.destination);
        source.start();
    } catch (error) {
        // 忽略音频节点异常
    }
}

/**
 * @Description 播放单个合成音
 * @param {Number} freq 起始频率
 * @param {Number} dur 时长秒
 * @param {String} type 波形 sine/triangle/square/sawtooth
 * @param {Number} vol 音量
 * @param {Number} slide_to 结束频率 可选
 * @param {Number} delay 延迟秒 可选
 */
export function play_game_tone(freq, dur, type, vol, slide_to, delay) {
    if( is_game_sound_muted() ) return;
    let ac = unlock_game_audio();
    if( !ac ) return;
    if( ac.state === 'running' ) {
        start_tone(ac, freq, dur, type, vol, slide_to, delay);
        return;
    }
    if( pending_tones.length < MAX_PENDING_SOUNDS ) {
        pending_tones.push([freq, dur, type, vol, slide_to, delay]);
    }
}

/**
 * @Description 播放噪声类音效(爆炸等)
 * @param {Number} dur 时长秒
 * @param {Number} vol 音量
 */
export function play_game_noise(dur, vol) {
    if( is_game_sound_muted() ) return;
    let ac = unlock_game_audio();
    if( !ac ) return;
    if( ac.state === 'running' ) {
        start_noise(ac, dur, vol);
        return;
    }
    if( pending_noises.length < MAX_PENDING_SOUNDS ) {
        pending_noises.push([dur, vol]);
    }
}
