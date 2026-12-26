import subprocess, json, time, os, concurrent.futures, re

ROOT = '/Users/wanglu/chimelong-3d-guide'
PID = 'ca13ea4c-edea-485b-b3b0-4774a2acf7a6'
VOICE = '7462472428438950452'  # 活泼女孩 (minimax_speech_2.6_hd)

items = [
    ('kid_welcome', '小朋友欢迎来到广州长隆！我是小隆姐姐！今天我们要一起探索大大的长隆度假区。你最喜欢毛茸茸的大熊猫，还是飞得高高的过山车呢？点一下你想去的地方，我们马上出发！'),
    ('kid_panda', '快看！那是圆滚滚的大熊猫！长隆住着全世界唯一的三胞胎大熊猫兄妹，哥哥叫萌萌，还有帅帅和酷酷。它们的黑眼圈大大的，每天最爱抱着竹子咔哧咔哧地啃。考考你，大熊猫刚生下来是什么颜色的？是粉红色的小肉团哦！'),
    ('kid_koala', '树上那个圆乎乎的灰色小球是谁呀？是考拉宝宝！考拉不是熊，它的肚子上有个育儿袋。它们每天要睡差不多二十个小时，最喜欢抱着桉树桉树叶当枕头。嘘，我们小声一点，别吵醒它啦！'),
    ('kid_tiger', '嗷呜！这里住着威风凛凛的大老虎和像雪一样白的白虎！老虎身上的条纹就像我们人类的指纹，每一只都不一样哦。等白虎跳水的时候，它扑通一声跳进水里，水花大不大？'),
    ('kid_giraffe', '长颈鹿为什么脖子这么长？因为它想吃到大树最顶上最嫩最香的叶子呀！它的舌头有五十厘米长，还是蓝紫色的呢，这样就不会被太阳晒黑啦！它的腿长长的，一步就能跨好远。'),
    ('kid_train', '嘟——嘟——小火车要开啦！我是小小火车司机！快坐稳扶好，我们要穿过非洲大草原啦。看窗外，斑马的条纹是黑底白毛还是白底黑毛呢？小火车免费坐，千万不能把手伸到窗外去哦！'),
    ('kid_cable', '哇，我们飞起来啦！坐在空中缆车里，就像坐在小鸟的翅膀上，下面所有的屋顶和小河都变得小小的。找到下面的长颈鹿了吗？从上往下看，它的影子也拉得好长好长！'),
    ('kid_rocket', '呼——看这辆红色火箭过山车，嗖的一下就冲上天空啦！想坐它有个勇敢小规则：身高要满一米四哦。不够高的小朋友别着急，我们可以去坐梦幻转马和飞马过山车，一样好玩！'),
    ('kid_carousel', '滴滴答答，音乐响起来啦！旋转木马像不像一个会转动的童话蛋糕？每一匹小木马都有自己的名字和漂亮的马鞍。选好你最喜欢的那一匹，抓紧金色的柱子，我们出发去童话王国！'),
    ('kid_circus', '欢迎来到超级热闹的大马戏！你看那个铁圆球里，摩托车叔叔们嗖嗖地绕着圈飞，好像都不会掉下来！还有小丑叔叔抛彩球逗大家笑。剧场里看表演不可以开闪光灯哦，把掌声送给他们吧！'),
    ('kid_birds', '快看天上飞过来的一大群鸟，这就是百鸟飞歌！那边粉红色的火烈鸟为什么穿粉红色的衣服呢？因为它们喜欢吃小虾，小虾里有让身体变粉的营养！所以吃得越多虾，羽毛就越粉红啦！'),
    ('kid_swan', '湖面上游过来的是黑天鹅和白天鹅！天鹅游泳的时候，脚蹼在水下面悄悄地划水。它们弯着长长的脖子，像数字二一样。你数一数，这里有几只天鹅呢？'),
]

jobs = {}
def submit(item):
    key, text = item
    out = f'public/assets/jimeng/narration/{key}.mp3'
    cmd = ['dreamina-canvas', 'node', 'create', 'audio', '--project-id', PID, '--mode', 'tts',
           '--model', 'minimax_speech_2.6_hd', '--voice-id', VOICE, '--prompt', text,
           '--title', f'童趣讲解-{key}', '--run', '--non-interactive', '--format', 'json']
    r = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT, timeout=90)
    try:
        d = json.loads(r.stdout)
    except Exception:
        return key, None
    if not d.get('ok') or not d.get('data', {}).get('submission'):
        print('FAIL submit', key, r.stdout[:200], flush=True)
        return key, None
    sub = d['data']['submission']
    sid = sub.get('submitId')
    print(f'SUBMITTED {key} credits={d["data"].get("quote",{}).get("maxCredits")} confirm={d["data"].get("quote",{}).get("confirmationRequired")}', flush=True)
    for w in range(4):
        wr = subprocess.run(['dreamina-canvas', 'operation', 'wait', sid, '--project-id', PID, '--format', 'json'], capture_output=True, text=True, cwd=ROOT, timeout=300)
        m = re.search(r'"resourceId"\s*:\s*"([0-9a-f-]{36})"', wr.stdout)
        if m and (wr.returncode == 0 or '"ok":true' in wr.stdout):
            res = m.group(1)
            dr = subprocess.run(['dreamina-canvas', 'resource', 'download', res, '--project-id', PID, '--output', out, '--format', 'json'], capture_output=True, text=True, cwd=ROOT, timeout=120)
            if os.path.exists(os.path.join(ROOT, out)) and os.path.getsize(os.path.join(ROOT, out)) > 5000:
                os.chmod(os.path.join(ROOT, out), 0o644)
                print(f'DONE {key} ({os.path.getsize(os.path.join(ROOT, out))} bytes)', flush=True)
                return key, {'audio': f'assets/jimeng/narration/{key}.mp3', 'text': text}
        time.sleep(5)
    return key, None

results = {}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
    for k, v in ex.map(submit, items):
        if v: results[k] = v
json.dump(results, open(os.path.join(ROOT, 'public/data/kidNarration.json'), 'w'), ensure_ascii=False, indent=1)
print(f'KID TTS COMPLETE: {len(results)}/{len(items)}')
