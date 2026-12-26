import subprocess, json, time, os, concurrent.futures

ROOT = '/Users/wanglu/chimelong-3d-guide'
PID = 'ca13ea4c-edea-485b-b3b0-4774a2acf7a6'
os.chdir(ROOT)

VOICE = '7592679314714268186'  # 生动解说
MODEL_TTS = 'minimax_speech_2.6_hd'

images = [
    ('mascot', '吉祥物小隆', '1:1', '一只原创的可爱小老虎导游吉祥物，名叫小隆，戴着卡其色探险家遮阳帽，背着蓝色小背包，举着一面黄色小导游旗，大眼睛微笑，橘色皮毛配白色肚皮，3D盲盒手办质感，柔和影棚光，干净的浅奶油色纯色背景，全身像，居中构图，画面中不要出现任何文字、字母或水印'),
    ('sky_panorama', '天空全景贴图', '21:9', '超宽画幅天空全景照片，湛蓝通透的岭南晴朗天空，层次丰富的洁白云朵和积云，画面最底部仅保留一条极窄的柔和绿色远山轮廓线（不超过画面高度5%），天空占95%以上，适合无缝环绕天空球贴图，真实自然摄影，不要出现建筑物、树木特写、飞机、文字或水印'),
    ('zone_paradise', '欢乐世界主题插画', '16:9', '梦幻主题游乐园概念艺术插画，全新奇幻马戏村风格：红色与金色相间的华丽马戏帐篷尖顶、彩虹色钢铁过山车俯冲翻转、欧式朋克钟楼与魔法城堡，蓝天白云下彩旗飘扬、气球飞舞，游客欢声笑语的广场，明亮饱和，皮克斯3D动画电影场景质感，画面中不要出现任何文字或水印'),
    ('zone_safari', '野生动物世界主题插画', '16:9', '野生动物世界主题艺术插画：蓝天白云下，观光缆车车厢飞越碧蓝天鹅湖与非洲稀树草原，长颈鹿群在草地上漫步，粉色火烈鸟群栖息湖边，可爱大熊猫在竹林中吃竹子，远处有白色老虎剪影，阳光透过亚热带雨林洒下丁达尔光束，细腻自然插画质感，无文字无水印'),
    ('zone_circus', '大马戏主题插画', '16:9', '国际大马戏剧院舞台概念艺术插画，宏大的圆形穹顶剧场内，璀璨聚光灯束穿透深蓝色夜空氛围，金色烟火绽放，空中杂技演员在彩带间飞舞剪影，舞台中央奇幻魔法水晶与旋转光环，红金蓝撞色灯光，华丽震撼的电影级视觉效果，不出现清晰人脸特写，画面中不要出现任何文字或水印'),
]

tts_items = [
    ('metro_plaza', '汉溪长隆地铁广场', '您现在位于汉溪长隆站外的地铁广场。乘坐地铁3号线或7号线，从D出口或E出口出站，步行约三分钟就能到达长隆欢乐世界南门。广场旁是免费穿梭巴士站，可直达野生动物世界、长隆酒店、熊猫酒店和大马戏。如果坐广东城际到广州长隆站，可从E口出站，换乘地铁或接驳巴士进园。'),
    ('paradise_intro', '长隆欢乐世界总览', '欢迎来到长隆欢乐世界！园区现已焕新为五大主题区：朋克奇境、全新开放的奇幻马戏村、尖叫地带、丛林探险和欢乐嘉年华。今天周六园区开放到晚上九点。追求刺激推荐火箭过山车、马戏过山车、弹射过山车和新项目超级激流；带娃家庭别错过梦幻转马和飞马家庭过山车。喜欢盖章打卡的话，记得留意优先通道标识哦。'),
    ('rocket_coaster', '火箭过山车', '眼前这台红白配色的巨型设备就是尖叫地带的招牌——火箭过山车！它能一次性带给您垂直跌落、倒挂俯冲和高速回旋三重刺激，全程推背感拉满。参玩身高需达到1.4米且不超过1.95米，体重135公斤以下。今天开放到21点。提醒：身高不足的小朋友可以由家长陪同去隔壁看表演或玩桑巴气球。'),
    ('circus_coaster', '马戏过山车与奇幻马戏村', '您现在身处全新开放的奇幻马戏村！这台彩虹轨道交织的红色巨兽就是备受期待的“马戏过山车”，官方图鉴称它带来逍遥搏击任飞翔的巅峰体验，身高要求1.4到1.95米。旁边还有魔力秋千、星际战舰，以及奇幻舞台上的阿卡贝拉、飘雪音乐派对和马戏盛典等精彩演出。今天奇幻舞台的表演从下午一点半一直持续到晚上七点。'),
    ('launch_coaster', '弹射过山车与朋克奇境', '欢迎来到充满蒸汽朋克机械美学的“朋克奇境”！中央这台是弹射过山车，零到极速的弹射起步只需一瞬间，身高要求1.3到1.95米、体重100公斤以下。同区还有超级海盗船、飓风飞椅和碰碰车，这几项今天都开放。朋克奇境的游乐设施不少支持优先通行服务，热门时段想少排队可以留意入口处的快趣达指引。'),
    ('super_rapids', '超级激流', '这是2025年12月全新开放的玩水项目——超级激流！登艇后沿着高空水道攀升，随后一冲而下激起巨大水花，乘风波浪的快乐莫过于此。身高要求1.2到1.95米，年龄在8到60周岁之间，体重不超过100公斤，1.2至1.4米的儿童需要家长陪同。特别提醒：想玩不湿身，记得在排队区提前备好雨衣哦！'),
    ('paradise_kids', '欢乐嘉年华与亲子提醒', '这里是五彩缤纷的欢乐嘉年华，最适合家庭慢游。梦幻转马、欢乐摩天轮、小飞椅、迷你海盗船都很适合亲子同乐。您看那座标志性的大摆锤，虽然造型震撼，但根据今天官方公告，超级大摆锤和龙卷风暴今天全天暂停开放，请勿跑空。另外十环过山车已于去年12月停运拆除，垂直过山车也正在升级改造，都暂未恢复接待。'),
    ('vertical_notice', '垂直过山车改造说明', '相信很多老玩家对垂直过山车充满期待。根据乐园官方公告，自2025年12月21日起，这台曾经的“全球过山车之王”已进行拆除式升级改造，目前暂停对客营运，恢复时间需等待另行公告。您可以看到现场设有施工围蔽，请远离施工区域、注意安全。现在园内的马戏过山车、火箭过山车和弹射过山车可以接棒满足您的过山车瘾！'),
    ('safari_intro', '野生动物世界总览', '欢迎来到长隆野生动物世界！这里于1997年12月26日开园，保育着500多种、超过两万只珍稀野生动物，也是全球唯一存活大熊猫三胞胎“萌帅酷”的家。园区有北门、南门和西门，首次到访强烈推荐从北门进，先坐免费小火车穿越草原猛兽区，再一路向南游览步行区。今天园区9点半开到18点，自驾游览区16点半停止进入。'),
    ('safari_train', '小火车游览', '前方是小火车乘车站，这可是长隆最经典的体验之一！免费乘坐，车程约30分钟，小火车会带你穿越五大洲风格的乘车游览区，近距离看长颈鹿、斑马、羚羊、亚洲象，还有狮子、老虎等猛兽在车窗外踱步。今天小火车运行时间是9点半到16点半，中途不停车，请坐在座位上不要把手伸出窗外。喂动物或拍照都请守规矩哦。'),
    ('safari_cable', '空中缆车', '想换个角度看动物？一定要试试免费的空中缆车！缆车有环园线和天鹅湖线两条路线，环园线大约30分钟，能从高空俯瞰东非草原上的长颈鹿和斑马群，还会低飞掠过天鹅湖。今天缆车运行时间是10点半到17点，您可以在熊猫乐园站或天鹅湖站乘坐。如果节假日排队太久，站点提供单项80元、多项210元的优先通行快趣达服务供参考。'),
    ('panda_zone', '熊猫乐园与大熊猫三胞胎', '这里是大熊猫迷的天堂——熊猫乐园区域！长隆拥有全球唯一存活的大熊猫三胞胎“萌帅酷”，毛茸茸的吃货们一整天不是在啃竹子就是在爬树卖萌。要特别提醒您：根据园区公告，熊猫村展区自2026年5月起暂停开放，想看大熊猫请移步到目前开放的熊猫乐园展区，或者乘坐空中缆车俯瞰熊猫家园。逛累了旁边的熊猫餐厅可以用餐。'),
    ('koala_zone', '考拉园', '欢迎来到呆萌担当考拉园！长隆拥有中国颇具规模的考拉种群，保育着多代同堂的考拉大家族。它们一天要睡将近20个小时，上午和傍晚喂食时间段更容易看到它们抱着桉树枝大口咀嚼的可爱模样。拍摄时请关掉闪光灯，保持安静，不要敲打玻璃惊扰这些小家伙。'),
    ('tiger_mountain', '百虎山与白虎跳水', '眼前山石峥嵘的区域就是百虎山，生活着威风凛凛的孟加拉虎和国宝级的珍稀白虎。最不可错过的表演是“白虎跳水”：饲养员在高处抛下鲜肉，白虎会腾空跃起扑向水面，激起大片水花！今天白虎跳水在11点20分有一场，12点半到16点半每半小时一场。百虎山区域10点15分开放。'),
    ('giraffe_safari', '长颈鹿广场与亚洲象园', '您现在看到的是优雅的长颈鹿广场，旁边不远就是亚洲象园。在长颈鹿广场可以购买树枝亲手投喂，记得把树枝举高，小心长颈鹿的长舌头和口水哦！亚洲象园可以看到三代同堂的大象家族。千万别错过大象传奇科普剧场，今天演出时间是中午12点半和下午3点。亚洲象园位于中心区，10点半开放。'),
    ('jurassic', '青龙山与侏罗纪森林', '走进青龙山，就像闯入了一座远古热带雨林。这里的侏罗纪森林用仿真机械恐龙和声光喷雾特效还原了史前场景，小朋友可能会又怕又爱！山里还藏着雨林仙踪和金蛇秘境，可以看到灵动的猿猴和各类爬行动物。青龙百虎区今天10点15分开园，“快乐森林”动物展示在11点10分、12点10分、14点10分等时段上演。'),
    ('swan_lake', '天鹅湖与鹈鹕飞翔', '眼前这片开阔的湖水就是天鹅湖，黑天鹅、白天鹅和鹈鹕在湖面上悠然游弋。每天清晨和傍晚是湖面最出片的时刻。这里还有精彩的“鹈鹕飞翔”展示，成群的鹈鹕掠过水面十分壮观！今天鹈鹕飞翔有9点45、10点半、11点半、13点半、14点半、16点半、17点、17点半共八场，时间很宽裕。'),
    ('circus_intro', '长隆国际大马戏总览', '这座白色穹顶建筑就是享誉世界的广州长隆国际大马戏！提醒您：大马戏实行一人一座一票制，不设免票儿童，1米以下或3岁以下婴幼儿不建议入场，如坚持入场需购买儿童票。今天12月26日共有两场演出：下午场16点半开演、15点验票；晚场19点半开演、18点25分验票。普通座不对号入座、先到先得，想要好视野记得提前到！'),
    ('circus_shows', '大马戏王牌剧目', '大马戏的演出凝聚了世界马戏艺术的精华。您一定要留意惊险刺激的《环球飞车》，多位摩托勇士在悬空铁笼里高速追逐；《风火轮》和《时空幻影》挑战人体极限；《流光梦舞》和《盛典狂欢》则用唯美的绸吊和灯光秀带来视觉冲击。入场请注意：剧场内禁止使用闪光灯和自拍杆，演出期间未经允许请勿录像，也别使用亲子安全绳。'),
    ('waterpark_intro', '长隆水上乐园', '这里是连续多年蝉联全球入园人数最多的水上乐园——长隆水上乐园！2025年重磅升级的风暴双响炮、冲天双浪板和磁力炮水上过山车都是世界级玩水设备，还有经典的超级造浪池和漂流河。不过现在正值冬季，2026年玩水经营期已经结束。如果您购买的是“长隆互动游戏嘉年华音乐盛典”午后票，今天16点到21点可以进入水上乐园指定活动区域参与音乐嘉年华，普通门票不包含哦。'),
    ('birds_intro', '长隆飞鸟乐园总览', '欢迎来到长隆飞鸟乐园！很多游客不知道，飞鸟乐园不在主度假区内，而是位于番禺会江附近，距离主园区约5公里。公共交通最方便的方式是坐地铁2号线到会江站C出口，换乘园区免费接驳车。这里最大的优势是鸟类大多自由散养，可以近距离观赏。今天开放时间是9点半到18点，下午5点停止入园。王牌演出“百鸟飞歌”非常壮观！'),
    ('birds_boat', '乘船探索秘境', '在飞鸟乐园最惬意的玩法就是“乘船探索秘境”了！您将乘坐游船穿梭在岛屿与红树林水道之间，近距离观赏来自世界五大洲30多种、近千只珍稀鸟类，还有专业导游讲解湿地生态。乘船需要另外购票，参考票价为每人35元，大船限乘10人、小船限乘8人，游船中途不停靠，运营时间一般为11点到17点。'),
    ('hotels_intro', '三大主题酒店怎么选', '打算住一晚深度游长隆，三家官方酒店各有特色：长隆酒店是经典之选，有著名的白虎自助餐厅，边用餐边看白虎；长隆熊猫酒店就在大马戏旁边，萌萌、帅帅、酷酷等亲子房型充满童趣，步行去欢乐世界北门和大马戏都很近；香江酒店靠近动物世界北门和105国道，性价比不错。三家酒店都是下午3点入住、次日11点退房，住客可享免费行李寄存和停车授权。'),
    ('travel_tips', '游园实用锦囊', '最后送您一份超实用的游园锦囊：第一，入园必须刷购票时的二代身份证原件，并配合安检。第二，2027年1月4日起儿童票、免票和青少年票将改为仅按年龄核验，不再按身高，带娃家庭购票前务必留意。第三，野生动物世界和飞鸟乐园除了婴儿食品和适量饮用水，谢绝外带其他食品饮料；欢乐世界则可以带本人食用的常温食品饮料。第四，全园禁飞无人机，游乐设施和密集区禁用自拍杆，也禁止携带儿童安全绳和露营车。祝您游园愉快！'),
]

music_items = [
    ('bgm_happy', '欢乐游园主题BGM', '45', '欢快明亮的主题乐园漫步背景音乐，轻快的管弦乐拨弦、木琴、钟琴与手风琴旋律交织，节奏活泼跳跃但不吵闹，充满童话感与度假欢乐氛围，纯器乐，无人声无歌词，适合循环播放'),
    ('bgm_jungle', '雨林探险环境BGM', '45', '轻松惬意的热带雨林探险氛围音乐，温暖的马林巴琴与尤克里里主旋律，轻柔的手鼓节奏，点缀自然的清脆鸟鸣与微风声，让人放松愉悦，纯音乐无歌词，适合动物园步行游览循环播放'),
]

jobs = {}
# Seed already-submitted jobs
jobs['hero_cover'] = {
    'kind': 'image', 'title': '长隆导览主视觉海报', 'submitId': 'e1cd7214-f20b-4da7-b789-1a4a986d8a6f',
    'nodeId': 'node_yfhawbt0yn', 'resourceId': 'c5c40e29-6b83-4d7f-bc76-5e2a632b5101',
    'out': 'public/assets/jimeng/img/hero_cover.jpg', 'ext': 'jpg'
}
jobs['narr_welcome'] = {
    'kind': 'tts', 'title': '导游欢迎词配音', 'submitId': '53dcf1e8-b1ab-4361-8978-1c6db2deb7e6',
    'nodeId': 'node_zsnfw05nny', 'resourceId': '3f338096-5ed1-4570-a2d3-929bb08c05f7',
    'out': 'public/assets/jimeng/narration/welcome.mp3', 'ext': 'mp3'
}

jobs_path = 'research/jimeng_jobs.json'
if os.path.exists(jobs_path):
    saved = json.load(open(jobs_path))
    for k, v in saved.items():
        if k not in jobs or saved[k].get('done'):
            jobs[k] = v

def save_jobs():
    clean = {}
    for k, v in jobs.items():
        clean[k] = {kk: v[kk] for kk in ('kind','title','submitId','nodeId','resourceId','out','ext','done') if kk in v}
    json.dump(clean, open(jobs_path, 'w'), ensure_ascii=False, indent=1)

jobs_path = 'research/jimeng_jobs.json'
if os.path.exists(jobs_path):
    saved = json.load(open(jobs_path))
    for k, v in saved.items():
        if k not in jobs or saved[k].get('done'):
            jobs[k] = v

norm = []
for k, t, ratio, prompt in images:
    norm.append(('image', k, t, prompt, ratio))
for k, t, text in tts_items:
    norm.append(('tts', k, t, text, None))
for k, t, dur, prompt in music_items:
    norm.append(('music', k, t, prompt, dur))

def dispatch(t):
    kind, key, title, text, extra = t
    if kind == 'image':
        return _submit_direct(key, title, 'image', text, extra)
    elif kind == 'tts':
        return submit_one_text(key, title, text)
    else:
        return submit_one_music(key, title, extra, text)

def _submit_direct(key, title, kind, prompt, ratio):
    return _run_create('image', key, title, [
        'dreamina-canvas', 'node', 'create', 'image', '--project-id', PID, '--mode', 't2i',
        '--model', 'seedream_5.5', '--ratio', ratio, '--resolution', '2K', '--count', '1',
        '--prompt', prompt, '--title', title, '--run', '--non-interactive', '--format', 'json'],
        f'public/assets/jimeng/img/{key}.jpg', 'jpg')

def submit_one_text(key, title, text):
    return _run_create('tts', key, title, [
        'dreamina-canvas', 'node', 'create', 'audio', '--project-id', PID, '--mode', 'tts',
        '--model', MODEL_TTS, '--voice-id', VOICE, '--prompt', text,
        '--title', f'讲解-{title}', '--run', '--non-interactive', '--format', 'json'],
        f'public/assets/jimeng/narration/{key}.mp3', 'mp3')

def submit_one_music(key, title, dur, prompt):
    return _run_create('music', key, title, [
        'dreamina-canvas', 'node', 'create', 'audio', '--project-id', PID, '--mode', 'music',
        '--model', 'seed_music_1.0', '--duration', dur, '--prompt', prompt,
        '--title', title, '--run', '--non-interactive', '--format', 'json'],
        f'public/assets/jimeng/bgm/{key}.mp3', 'mp3')

def _run_create(kind, key, title, cmd, out, ext):
    if key in jobs and jobs[key].get('submitId') and not jobs[key].get('needCredit'):
        return key, jobs[key]
    for attempt in range(3):
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT, timeout=120)
        except Exception as e:
            print('EXC', key, e, flush=True)
            time.sleep(5); continue
        open(f'research/jimeng_receipts/{key}.json', 'w').write(r.stdout or r.stderr)
        try:
            d = json.loads(r.stdout)
        except Exception:
            d = {}
        if d.get('ok') and d.get('data', {}).get('submission'):
            sub = d['data']['submission']
            res = (sub.get('resources') or [{}])[0].get('resourceId')
            rec = {'kind': kind, 'title': title, 'submitId': sub.get('submitId'),
                   'nodeId': d['data']['node']['nodeId'], 'resourceId': res, 'out': out, 'ext': ext,
                   'state': sub.get('state')}
            jobs[key] = rec
            save_jobs()
            print(f'SUBMITTED {key}: state={rec["state"]} credits={d["data"].get("quote",{}).get("maxCredits")} confirm={d["data"].get("quote",{}).get("confirmationRequired")}', flush=True)
            return key, rec
        else:
            err = d.get('error', {})
            print(f'SUBMIT FAIL {key} try{attempt+1}: code={err.get("code")} msg={err.get("message")} creditConf={d.get("creditConfirmation")}', flush=True)
            if d.get('partialData', {}).get('items'):
                it = d['partialData']['items'][0]
                jobs[key] = {'kind': kind, 'title': title, 'submitId': it.get('submitId'), 'nodeId': it.get('nodeId'), 'out': out, 'ext': ext, 'needCredit': d.get('creditConfirmation')}
                save_jobs()
                return key, jobs[key]
        time.sleep(5)
    return key, None

print('Starting submissions...', flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
    list(ex.map(dispatch, norm))

print('Starting waits & downloads...', flush=True)
def wait_download(kv):
    key, j = kv
    if j.get('done') and os.path.exists(j['out']) and os.path.getsize(j['out']) > 1000:
        return key, True
    if j.get('needCredit'):
        print(f'SKIP {key} needs credit approval: {j["needCredit"]}', flush=True)
        return key, False
    for attempt in range(3):
        try:
            r = subprocess.run(['dreamina-canvas', 'operation', 'wait', j['submitId'], '--project-id', PID, '--format', 'json'],
                               capture_output=True, text=True, cwd=ROOT, timeout=600)
            open(f'research/jimeng_receipts/{key}_wait.json', 'w').write(r.stdout or r.stderr)
            d = json.loads(r.stdout)
            # extract resource id from common shapes
            txt = r.stdout
            import re
            m = re.search(r'"resourceId"\s*:\s*"([0-9a-f-]{36})"', txt)
            res_id = m.group(1) if m else j.get('resourceId')
            # check terminal success in data
            st = json.dumps(d.get('data', {}))
            ok_state = ('"succeeded"' in st or '"success"' in st.lower() or d.get('ok'))
            if res_id and ok_state:
                dr = subprocess.run(['dreamina-canvas', 'resource', 'download', res_id, '--project-id', PID, '--output', j['out'], '--format', 'json'],
                                    capture_output=True, text=True, cwd=ROOT, timeout=180)
                if os.path.exists(j['out']) and os.path.getsize(j['out']) > 1000:
                    jobs[key]['resourceId'] = res_id
                    jobs[key]['done'] = True
                    save_jobs()
                    print(f'DOWNLOADED {key} -> {j["out"]} ({os.path.getsize(j["out"])} bytes)', flush=True)
                    return key, True
                else:
                    print(f'DL FAIL file missing {key}: {dr.stdout[:200]}', flush=True)
            else:
                print(f'WAIT state not success {key}: {r.stdout[:400]}', flush=True)
        except Exception as e:
            print(f'WAIT EXC {key} try{attempt+1}: {e}', flush=True)
        time.sleep(8)
    return key, False

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    results = list(ex.map(wait_download, list(jobs.items())))

ok_count = sum(1 for _, ok in results if ok)
save_jobs()
print(f'ALL DONE: {ok_count}/{len(results)} succeeded', flush=True)
