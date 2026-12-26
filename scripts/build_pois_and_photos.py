# -*- coding: utf-8 -*-
import json, math, os, re, html, base64, urllib.request, subprocess, concurrent.futures

ROOT = '/Users/wanglu/chimelong-3d-guide'
RES = os.path.join(ROOT, 'research')
OUT_DATA = os.path.join(ROOT, 'public/data')
OUT_PHOTOS = os.path.join(ROOT, 'public/assets/photos')
OUT_MAPS = os.path.join(ROOT, 'public/assets/maps')
os.chdir(RES)

map_data = json.load(open(os.path.join(OUT_DATA, 'mapData.json')))
origin = map_data['origin']
M_LAT, M_LON = origin['mLat'], origin['mLon']
LAT0, LON0 = origin['lat'], origin['lon']
grid_info = map_data['grid']
CELL, NX, NZ, GX0, GZ0 = grid_info['cell'], grid_info['nx'], grid_info['nz'], grid_info['minX'], grid_info['minZ']
gbits = base64.b64decode(grid_info['b64'])
walk_arr = [1 if (gbits[i >> 3] & (1 << (i & 7))) else 0 for i in range(NX * NZ)]

state = json.load(open('poi_build_state.json'))
walk_polys = state['walkPolys']
park_ll = state['park_ll']

def to_m(lon, lat):
    return round((lon - LON0) * M_LON, 1), round((LAT0 - lat) * M_LAT, 1)

def to_ll(x, z):
    return round(LON0 + x / M_LON, 6), round(LAT0 - z / M_LAT, 6)

def is_walkable_xy(x, z):
    gx = int((x - GX0) / CELL)
    gz = int((z - GZ0) / CELL)
    if gx < 0 or gz < 0 or gx >= NX or gz >= NZ: return False
    return walk_arr[gz * NX + gx] == 1

def nearest_walkable(x, z, max_r=60):
    if is_walkable_xy(x, z): return (round(x,1), round(z,1))
    for r in range(6, max_r+1, 4):
        for deg in range(0, 360, 15):
            rad = math.radians(deg)
            nx, nz = x + r*math.cos(rad), z + r*math.sin(rad)
            if is_walkable_xy(nx, nz):
                return (round(nx,1), round(nz,1))
    return (round(x,1), round(z,1))

walk_segs = []
for poly in walk_polys:
    for i in range(len(poly)-1):
        x1, z1 = poly[i]; x2, z2 = poly[i+1]
        walk_segs.append((x1, z1, x2, z2, (x1+x2)/2, (z1+z2)/2))

def dist_to_seg(px, pz, x1, z1, x2, z2):
    dx, dz = x2-x1, z2-z1
    l2 = dx*dx + dz*dz
    t = max(0.0, min(1.0, ((px-x1)*dx + (pz-z1)*dz)/l2)) if l2 > 1e-9 else 0.0
    return math.hypot(px - (x1+t*dx), pz - (z1+t*dz))

def snap_to_walk(lat, lon, max_dist=60):
    x, z = to_m(lon, lat)
    best = None; bestd = max_dist
    for x1, z1, x2, z2, cx, cz in walk_segs:
        if abs(cx - x) > max_dist + 20 or abs(cz - z) > max_dist + 20: continue
        dx, dz = x2-x1, z2-z1
        l2 = dx*dx + dz*dz
        t = max(0.0, min(1.0, ((x-x1)*dx + (z-z1)*dz)/l2)) if l2 > 0 else 0.0
        px, pz = x1 + t*dx, z1 + t*dz
        d = math.hypot(px - x, pz - z)
        if d < bestd and is_walkable_xy(px, pz):
            bestd = d; best = (px, pz)
    if best: return best
    return nearest_walkable(x, z, 50)

def place_anchor(lat, lon, mode='exact'):
    if mode == 'snap':
        mx, mz = snap_to_walk(lat, lon, 60)
        approx = True
    else:
        mx, mz = to_m(lon, lat)
        approx = (mode == 'approx')
    # find spawn point at distance 18..30m with good path access
    best = None; best_score = -1e9
    for r in (16, 22, 28):
        for deg in range(0, 360, 15):
            rad = math.radians(deg)
            sx, sz = mx + r*math.cos(rad), mz + r*math.sin(rad)
            if not is_walkable_xy(sx, sz): continue
            # also verify line between spawn and near anchor doesn't cross deep water/building? keep simple
            near_p = 60.0
            for x1, z1, x2, z2, cx, cz in walk_segs:
                if abs(cx - sx) > 35 or abs(cz - sz) > 35: continue
                d = dist_to_seg(sx, sz, x1, z1, x2, z2)
                if d < near_p: near_p = d
            score = (40 - near_p) - abs(r - 22)*0.6
            if score > best_score:
                best_score = score; best = (round(sx,1), round(sz,1))
    if best is None:
        sx, sz = nearest_walkable(mx + 16, mz + 16, 60)
    else:
        sx, sz = best
    return mx, mz, sx, sz, approx

# Clean official detail lookup: (park, title) -> detail
poi_details_v2 = json.load(open('poi_details_v2.json'))
clean_details = json.load(open('details_clean.json'))

park_of_file = {'paradise':'paradise','safari':'safari','water':'water','circus':'circus','birds':'birds'}
detail_text_map = {}
detail_img_map = {}
for item in poi_details_v2:
    # extract numeric id
    m = re.search(r'_(?:exhibition|play)_(\d+)$', item['id'])
    num = m.group(1) if m else item['id']
    detail_img_map[(item['park'], item['title'].strip())] = item['imgs']
for d in clean_details:
    fn = d['file']
    pk = 'paradise' if 'chimelongparadise' in fn else 'safari' if 'safaripark' in fn else 'water' if 'waterpark' in fn else 'circus' if 'circus' in fn else 'birds'
    m = re.search(r'_(?:exhibition|play)_(\d+)\.html', fn)
    num = m.group(1) if m else ''
    detail_text_map[(pk, d['title'].strip())] = (num, d['lines'])

# Also find official page url from details_clean filename
def official_detail_url(park, title):
    info = detail_text_map.get((park, title))
    if not info: return ''
    num = info[0]
    base = {
        'paradise': 'https://www.chimelong.com/gz/chimelongparadise/',
        'safari': 'https://www.chimelong.com/gz/safaripark/',
        'water': 'https://www.chimelong.com/gz/waterpark/',
        'circus': 'https://www.chimelong.com/gz/circus/play/',
        'birds': 'https://www.chimelong.com/gz/birdspark/',
    }[park]
    sub = 'play/' if park == 'circus' else 'exhibition/'
    return f'{base}{sub}{num}.html'

# Narration map: audio key -> (text) extracted from jimeng_batch.py literals? Re-declare mapping from generated mp3 keys by reading script AST
import ast
tree_ast = ast.parse(open(os.path.join(ROOT, 'scripts/jimeng_batch.py')).read())
narration_map = {}
for node in tree_ast.body:
    if isinstance(node, ast.Assign):
        for t in node.targets:
            if isinstance(t, ast.Name) and t.id == 'tts_items':
                for tup in node.value.elts:
                    key = ast.literal_eval(tup.elts[0])
                    text = ast.literal_eval(tup.elts[2])
                    narration_map[key] = text
# welcome text from earlier
narration_map['welcome'] = '欢迎来到广州长隆旅游度假区！我是您的专属导游小隆。现在您正站在汉溪长隆地铁站旁的度假区广场，前方可以通往长隆欢乐世界、野生动物世界和长隆国际大马戏。点击屏幕即可开始第一人称自由漫游，按W、A、S、D移动，鼠标转动视角，也可以随时打开地图一键传送到各个园区。'

STATUS_LABELS = {
    'open': '开放中', 'partial': '部分时段开放', 'paused_today': '今日暂停', 'renovation': '升级改造中',
    'closed_long': '已停运', 'season_closed': '季节闭园'
}

pois = []
poi_index = {}
download_tasks = []  # (url, out_path_no_ext)

def add_poi(id, name, category, park, zone, lat, lon, **kw):
    if id in poi_index:
        raise ValueError('duplicate poi id ' + id)
    mode = kw.pop('mode', 'exact')
    mx, mz, sx, sz, approx_auto = place_anchor(lat, lon, mode)
    # Override anchor model coords for exact items too; marker & navigation target = (sx,sz) walkable
    llx, llz = to_ll(sx, sz)
    status = kw.pop('status', 'open')
    desc = kw.pop('description', '').strip()
    # clean official lines if requested via ref_title
    ref_title = kw.pop('ref_title', None)
    photos = kw.pop('photos', None)
    photo_kind = kw.pop('photo_kind', '官网实拍')
    if ref_title:
        pk_for_ref = kw.get('ref_park', park if park in ('paradise','safari','water','circus','birds') else 'paradise')
        lines_info = detail_text_map.get((pk_for_ref, ref_title.strip()))
        if lines_info and not kw.pop('useOfficialDesc', False):
            # use first 1-2 descriptive lines that are not pure safety lists as supplement
            cand = []
            lines_seq = lines_info[1] if isinstance(lines_info, tuple) else (lines_info.get('lines', []) if isinstance(lines_info, dict) else [])
            for l in lines_seq:
                if l in ('身高限制：', '安全守则：', '注意事项：', '游玩须知：', '限制设施', '快速腕带') or l.startswith('为保障') or l.startswith('1、') or l.startswith('2、'):
                    if cand: break
                    continue
                cand.append(l)
                if len(cand) >= 3: break
            if cand and not desc:
                desc = ' '.join(cand)
        urls = detail_img_map.get((pk_for_ref, ref_title.strip()), [])
        local_photos = []
        for i, u in enumerate(urls[:2]):
            outp = f'{id}_{i+1}'
            download_tasks.append((u, outp))
            local_photos.append(outp)  # extension resolved after download
        if not photos and local_photos:
            photos = local_photos
    url = kw.pop('url', '') or (official_detail_url(ref_park if (ref_park := kw.pop('ref_park', '')) else (park if park in ('paradise','safari','water','circus','birds') else 'paradise'), ref_title) if ref_title else '')
    narr_key = kw.pop('narr_key', None)
    narration_text = kw.pop('narration_text', desc[:220])
    audio = ''
    if narr_key and narr_key in narration_map:
        audio = f'assets/jimeng/narration/{"welcome" if narr_key=="welcome" else narr_key}.mp3'
        narration_text = narration_map[narr_key]
    elif narr_key == 'welcome':
        audio = 'assets/jimeng/narration/welcome.mp3'

    # resolve photos list into objects {src, kind} placeholder (ext resolved after downloads)
    ph_entries = []
    if photos:
        for p in photos:
            if isinstance(p, dict):
                if 'task' in p:
                    ph_entries.append(p)
                else:
                    src = str(p.get('src', ''))
                    if src.startswith('assets/jimeng') or src.startswith('assets/maps'):
                        ph_entries.append(p)
                    elif src.startswith('assets/photos/'):
                        # convert to task key basename without ext
                        base = src.split('/')[-1].rsplit('.', 1)[0]
                        ph_entries.append({'task': base, 'kind': p.get('kind', photo_kind)})
                    else:
                        ph_entries.append({'task': src, 'kind': p.get('kind', photo_kind)})
            elif p.startswith('assets/'):
                ph_entries.append({'src': p, 'kind': photo_kind})
            else:
                ph_entries.append({'task': p, 'kind': photo_kind})

    poi = {
        'id': id, 'name': name, 'category': category, 'park': park, 'zone': zone,
        'lat': llx, 'lon': llz, 'x': sx, 'z': sz, 'mx': mx, 'mz': mz, 'spawn': [sx, sz],
        'status': status, 'statusLabel': STATUS_LABELS[status],
        'approx': bool(kw.pop('approx', False) or approx_auto),
        'description': desc, 'photos': ph_entries, 'photoKind': photo_kind,
        'narrationText': narration_text, 'url': url,
    }
    if audio: poi['narrationAudio'] = audio
    # copy remaining fields (openHours, height, minH, maxH, weight, age, priorityPass, thrill, duration, tips, showTimes, tags, model, mapView, areaType, etc.)
    for k, v in kw.items():
        poi[k] = v
    pois.append(poi)
    poi_index[id] = poi
    return poi

# Helper for paradise POIs from verified schedule + map legend
def p_ride(id, name, zone, lat, lon, minH, maxH, heightTxt, openH, desc, **kw):
    model = kw.pop('model', None)
    p = add_poi(id, name, 'ride', 'paradise', zone, lat, lon, mode=kw.pop('mode', 'exact'),
                height=heightTxt, minH=minH, maxH=maxH if maxH else 99,
                openHours=openH, description=desc, **kw)
    if model: p['model'] = model
    return p

# ================= PARADISE (欢乐世界) =================
add_poi('p_gate_south', '欢乐世界南门', 'gate', 'paradise', '南门广场', 22.99868, 113.32305, mode='approx',
        openHours='10:00–21:00（周六至周日，2026.12.11–12.28期间）', description='长隆欢乐世界南门是最靠近地铁的入口。乘坐地铁3号线或7号线至汉溪长隆站，从D出口或E出口步行约3–5分钟即可抵达。入园需刷购票时登记的二代身份证原件并配合安检。',
        tips=['地铁D/E出口出站即到长隆地铁广场，认准欢乐世界南门牌坊', '南门广场旁有接驳巴士站可前往其他园区', '未满16周岁游客须由16周岁以上成人陪同入园'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        model={'type': 'gate', 'w': 26, 'h': 12, 'color': 0xe0483e}, tags=['南门', '地铁', '入口'], narration_text='欢乐世界南门距离地铁三号线、七号线汉溪长隆站D、E出口最近，步行约三到五分钟即可到达。请提前准备好购票时使用的二代身份证原件，配合安检后刷证入园。')

add_poi('p_gate_north', '欢乐世界北门', 'gate', 'paradise', '北门广场', 23.0053, 113.3270, mode='snap',
        openHours='10:00–21:00', description='欢乐世界北门靠近长隆酒店、长隆国际大马戏和熊猫酒店方向。住在周边酒店或看完大马戏的游客可从这里进出。',
        tips=['从熊猫酒店或长隆酒店步行前往北门较近', '北门出去离大马戏剧场很近，适合衔接傍晚场演出'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        model={'type': 'gate', 'w': 24, 'h': 11, 'color': 0xe0483e}, tags=['北门', '入口'])

# 朋克奇境
p_ride('p_launch', '弹射过山车', '朋克奇境', 23.002926, 113.323958, 1.3, 1.95,
       '1.3–1.95米（体重≤100公斤；年龄小于10岁儿童需家长陪同）', '10:00–21:00',
       '弹射起步，冲上云霄！蒸汽朋克风主题区“朋克奇境”的王牌项目，强劲动力瞬间加速，带来呼啸而出的推背冲击。支持优先通行（快趣达）服务。',
       priorityPass=True, thrill=5, duration='约30–60分钟（含排队）', tags=['刺激', '过山车', '朋克奇境', '新项目', '快趣达'],
       ref_title='弹射过山车', narr_key='launch_coaster',
       tips=['身高不足1.3米或超过1.95米不可乘坐', '体重超过100公斤或不足10岁无成人陪同不可参玩', '佩戴好压肩束缚，勿携带手机、自拍杆等易松脱物品', '热门时段可使用付费“快趣达”优先通行'],
       model={'type': 'launch_coaster', 'color': 0xf59e0b}, ref_park='paradise')

p_ride('p_pirate', '超级海盗船', '朋克奇境', 23.002571, 113.324157, 1.1, 1.9,
       '1.1–1.9米，体重20–120公斤（6–8周岁或1.1–1.3米儿童需家长陪同）', '10:00–21:00',
       '狂风呼啸，巨浪翻涌，船身直逼天际！2025年全新投入运营的大型海盗船，摆幅与视觉特效全面升级。',
       priorityPass=True, thrill=4, duration='约20–40分钟', tags=['刺激', '海盗船', '新项目', '朋克奇境', '快趣达'],
       ref_title='超级海盗船', narr_key='launch_coaster',
       tips=['晕车晕船体质建议先玩温和项目热身', '儿童需遵守陪同规则'],
       model={'type': 'pirate_ship'}, ref_park='paradise')

p_ride('p_hurricane_chair', '飓风飞椅', '朋克奇境', 23.00285, 113.32455, 1.2, 1.9,
       '1.2–1.9米，体重20–100公斤（1.2–1.3米儿童需家长陪同）', '09:30–21:00',
       '你的尖叫，决定飞椅的轨迹！高大塔架带动座椅高速旋转并向外飞甩，在朋克奇境上空迎风翱翔。',
       priorityPass=True, thrill=3, duration='约20–30分钟', tags=['飞椅', '亲子', '朋克奇境'],
       ref_title='飓风飞椅', mode='approx',
       model={'type': 'swing_chair'}, ref_park='paradise')

p_ride('p_bumper', '碰碰车', '朋克奇境', 23.00265, 113.32495, 1.1, 99,
       '1.1米以上（1.1–1.4米儿童需家长陪同）', '09:30–20:30',
       '这里不用驾照，无须遵守交通规则，你可开车横冲直撞！室内欢乐碰撞，适合全家一起上阵。',
       priorityPass=False, thrill=2, duration='约20–30分钟', tags=['亲子', '室内', '碰碰车', '朋克奇境'],
       ref_title='碰碰车', mode='snap',
       model={'type': 'flat_ride_building', 'color': 0x2bb3a3, 'roof': '齿轮圆顶'})

# 奇幻马戏村 (全新区域)
p_ride('p_circus_coaster', '马戏过山车', '奇幻马戏村', 23.003756, 113.326958, 1.4, 1.95,
       '1.4–1.95米（未满12岁儿童须家长陪同；官网标注体重135公斤以下，另未满9周岁或65周岁以上人士不建议乘坐）', '10:00–21:00',
       '“逍遥搏击任飞翔，彩虹绘出真体验”——全新主题区奇幻马戏村的镇园招牌，彩虹色巨型轨道翻飞交错，带来上天入地的巅峰过山车体验。优先通道覆盖。',
       priorityPass=True, thrill=5, duration='约40–80分钟（含排队）', tags=['必玩', '过山车', '新项目', '奇幻马戏村', '快趣达'],
       ref_title='马戏过山车', narr_key='circus_coaster',
       tips=['全球过山车爱好者新宠，建议开园后优先打卡或购买快趣达', '未满12周岁儿童须在成人陪同下乘坐', '高血压、心脑血管/颈背疾病、孕妇等人士请勿乘坐'],
       model={'type': 'circus_coaster'}, ref_park='paradise')

p_ride('p_magic_swing', '魔力秋千', '奇幻马戏村', 23.00362, 113.32605, 1.1, 1.9,
       '1.1–1.9米，体重20–90公斤（1.1–1.4米儿童需家长陪同）', '09:30–21:00',
       '一荡飞天的刺激与失重感！秋千座舱拉升至高空后大幅摆荡，仿佛在空中自由飞舞。',
       thrill=4, duration='约20–40分钟', tags=['秋千', '奇幻马戏村', '新项目'],
       ref_title='魔力秋千', mode='snap',
       model={'type': 'pendulum', 'scale': 0.65}, ref_park='paradise')

p_ride('p_starship', '星际战舰', '奇幻马戏村', 23.00405, 113.32655, 1.1, 1.9,
       '1.1–1.9米，体重20–100公斤（6–8周岁或1.1–1.3米儿童需家长陪同）', '10:00–21:00',
       '登舰，开启星际远征！2025年全新设备，战舰模拟飞行与动感旋转结合，下一秒冲破大气层。',
       thrill=4, duration='约20–40分钟', tags=['新项目', '动感', '奇幻马戏村'],
       ref_title='星际战舰', mode='approx',
       model={'type': 'flat_ride_building', 'color': 0x334155, 'roof': '科幻飞碟'})

add_poi('p_circus_stage', '奇幻舞台（奇幻马戏村）', 'show', 'paradise', '奇幻马戏村', 23.0033, 113.32585, mode='snap',
        openHours='今日演出：13:30 / 14:55 / 16:25（阿卡贝拉）；18:00（飘雪音乐派对）；19:00（马戏盛典）；19:25（廿四味女团—马戏星信使）；19:45（独宠你—WAVE少年团）',
        description='奇幻马戏村的露天演艺核心，从午后到夜晚轮番上演无伴奏合唱、飘雪音乐派对与奇幻马戏盛典，冬季圣诞氛围拉满。',
        showTimes=['13:30 阿卡贝拉', '14:55 阿卡贝拉', '16:25 阿卡贝拉', '18:00 飘雪音乐派对', '19:00 马戏盛典', '19:25 廿四味女团—马戏星信使', '19:45 独宠你—WAVE少年团'],
        tips=['飘雪音乐派对和马戏盛典是晚间重头戏', '露天演出遇恶劣天气可能调整，请以现场广播为准'],
        photos=['assets/jimeng/img/zone_circus.jpg'], photo_kind='AI主题插画',
        tags=['演出', '夜间', '圣诞', '奇幻马戏村'], model={'type': 'circus_stage'})

add_poi('p_circus_parade_sq', '马戏广场（冬季小巡游）', 'show', 'paradise', '奇幻马戏村', 23.00305, 113.3256, mode='snap',
        openHours='今日演出：13:10（马戏冬季小巡游）',
        description='奇幻马戏村门户广场，午后有充满童趣的马戏冬季小巡游，与马戏精灵近距离互动合影。',
        showTimes=['13:10 马戏冬季小巡游'],
        photos=['assets/jimeng/img/zone_circus.jpg'], photo_kind='AI主题插画',
        tags=['巡游', '互动', '亲子'], model={'type': 'plaza_decor'})

p_ride('p_weird_circus', '诡异马戏团', '奇幻马戏村', 23.00385, 113.3255, 1.0, 99,
       '1米以上（4–8周岁儿童需家长陪同）', '11:00–19:00',
       '沉浸式暗黑马戏主题体验馆，光影与机关交织，胆大的朋友可以来挑战胆量。',
       thrill=3, duration='约15–20分钟', tags=['鬼屋', '室内', '惊悚'],
       mode='approx', model={'type': 'flat_ride_building', 'color': 0x581c87, 'roof': '尖顶帐篷'})

# 尖叫地带
p_ride('p_rocket', '火箭过山车', '尖叫地带', 23.001985, 113.326097, 1.4, 1.95,
       '1.4–1.95米（体重135公斤以下）', '11:00–21:00',
       '三重激爽劲mix：垂直跌落、倒挂俯冲、高速回旋！红白相间的巨型轨道极具视觉冲击力，一次性集齐三种过山车经典刺激元素，是尖叫地带的人气王。',
       priorityPass=True, thrill=5, duration='约40–70分钟（含排队）', tags=['必玩', '过山车', '刺激', '尖叫地带', '快趣达'],
       ref_title='火箭过山车', narr_key='rocket_coaster',
       tips=['垂直跌落瞬间推背感极强，务必确认压肩扣紧', '不建议饭后立即乘坐', '配带儿童可请一位家长陪同游玩或使用轮换照看'],
       model={'type': 'rocket_coaster'}, ref_park='paradise')

p_ride('p_speed_jump', '极速跳跃', '尖叫地带', 23.00165, 113.3267, 1.1, 99,
       '1.1米以上（1.1–1.4米儿童需家长陪同）', '11:00–20:00',
       '体验极速之旅，让心自由飞！连续跳跃弹射带来阵阵失重快感。',
       thrill=3, duration='约20分钟', tags=['跳跃', '尖叫地带'],
       ref_title='极速跳跃', mode='snap', model={'type': 'drop_small'})

p_ride('p_samba_balloon', '桑巴气球', '尖叫地带', 23.00145, 113.32635, 1.05, 99,
       '1.05米以上（1.05–1.2米儿童需家长陪同）', '11:00–20:00',
       '乘坐漂亮气球，仿佛在充满热情的南美大地上跳着动人的桑巴舞。旋转与自转结合，温和又欢快。',
       thrill=2, duration='约15–25分钟', tags=['亲子', '温和', '尖叫地带'],
       ref_title='桑巴气球', mode='approx', model={'type': 'balloon_ride'})

add_poi('p_star_theatre', '巨星剧场', 'show', 'paradise', '尖叫地带', 23.0022, 113.3268, mode='snap',
        openHours='今日演出：13:00 / 16:30（《极潮派》）',
        description='尖叫地带主力剧场，上演青春动感的《极潮派》极限运动与街舞融合秀，感受年轻热血的潮流能量。',
        showTimes=['13:00 极潮派', '16:30 极潮派'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        tags=['演出', '剧场', '室内'], model={'type': 'theatre', 'color': 0x2563eb})

# 欢乐嘉年华
p_ride('p_super_rapids', '超级激流', '欢乐嘉年华', 23.001116, 113.323655, 1.2, 1.95,
       '1.2–1.95米（体重≤100公斤，8–60周岁；1.2–1.4米儿童需家长陪同）', '10:30–21:00',
       '2025年12月21日全新启幕的明星项目！乘艇攀升后从高处一冲而下，劈开巨浪激起漫天水花，一冲而下的刺激与乘风破浪的快乐双重叠加。支持优先通行。',
       priorityPass=True, thrill=4, duration='约30–60分钟', tags=['必玩', '新项目', '水上', '激流', '快趣达'],
       ref_title='超级激流', narr_key='super_rapids',
       tips=['会溅湿衣物，建议在排队区购买雨衣（注意保管手机）', '冬季游玩注意防风保暖，湿身后及时更换', '8–60周岁、体重≤100公斤方可参玩'],
       model={'type': 'log_flume'}, ref_park='paradise')

p_ride('p_carousel', '梦幻转马', '欢乐嘉年华', 23.00165, 113.32475, 0.7, 99,
       '0.7米以上（0.7–1.1米儿童需家长陪同）', '10:00–21:00',
       '骑上木马，进入浪漫神奇的童话世界！双层华丽旋转木马是乐园公认的最出片打卡点之一，夜晚灯光亮起尤其梦幻。',
       priorityPass=True, thrill=1, duration='约15–25分钟', tags=['必打卡', '拍照', '亲子', '浪漫', '情侣', '快趣达'],
       ref_title='梦幻转马', mode='approx',
       tips=['傍晚亮灯后拍照最有童话感', '热门时段排队较长，可错峰在巡游时前来'],
       model={'type': 'carousel'}, ref_park='paradise')

p_ride('p_ferris', '欢乐摩天轮', '欢乐嘉年华', 23.00125, 113.32495, 0.9, 99,
       '0.9米以上（0.9–1.1米儿童需家长陪同）', '10:00–20:00',
       '在空中转悠，充满了欢乐与童真。登上缤纷座舱缓缓升空，俯瞰欢乐世界全景与远处城市天际线。',
       thrill=1, duration='约20–30分钟', tags=['摩天轮', '拍照', '亲子', '情侣'],
       ref_title='欢乐摩天轮', mode='approx', model={'type': 'ferris_wheel'})

p_ride('p_swing_pendulum', '超级大摆锤', '欢乐嘉年华', 23.000559, 113.323860, 1.4, 1.95,
       '1.4–1.95米', '今日全天暂停开放（2026.12.26官方公告）',
       '大型机动游乐设施，天旋地转之间体验欢乐风暴，挑战心理承受极限。注意：根据今日（2026年12月26日）官方营运公告，超级大摆锤全天暂停开放！',
       status='paused_today', priorityPass=True, thrill=5, duration='恢复后约30–60分钟', tags=['暂停开放', '刺激', '大摆锤'],
       ref_title='超级大摆锤', mode='exact',
       tips=['今日官方公告全天暂停，请勿跑空', '可改玩旁边的火箭过山车、马戏过山车或弹射过山车'],
       model={'type': 'pendulum'}, ref_park='paradise')

p_ride('p_drop_tower', '自由落体', '欢乐嘉年华', 23.000842, 113.325144, 1.4, 1.9,
       '1.4–1.9米', '10:30–21:00',
       '不受任何阻力，体验瞬间失重的感觉！高耸入云的跳楼机缓缓升至顶端，俯瞰全园后突然释放，心跳瞬间飙升。',
       priorityPass=True, thrill=5, duration='约20–40分钟', tags=['刺激', '跳楼机', '失重', '快趣达'],
       ref_title='自由落体', model={'type': 'drop_tower'})

# Other carnival rides (compact generator with exact verified times from poster)
carnival_small = [
    ('p_happy_jump', '欢乐跳跳', 1.2, 1.95, '1.2–1.95米', '10:00–21:00', '极具动感体验的亲子互动弹跳设施，也是自由落体的温和入门版。', 23.00095, 113.3243),
    ('p_rock_car', '霹雳转车', 1.2, 99, '1.2米以上', '10:30–20:00', '坐上霹雳转车，开展你的漂移之旅！', 23.00142, 113.32545),
    ('p_fly_wheel', '飞天魔轮', 1.4, 1.95, '1.4–1.95米', '10:30–21:00', '体验战斗机空中360°旋转的快感。', 23.00072, 113.3244),
    ('p_swing_house', '摇摆屋', 0.9, 99, '0.9米以上（0.9–1.1米儿童需家长陪同）', '10:30–21:00', '让我们尽情摇摆，在空中快乐、放松。', 23.00105, 113.32455),
    ('p_glide_wing', '滑翔飞翼', 1.0, 99, '1米以上（1–1.2米儿童需家长陪同）', '10:30–21:00', '驾驭奇妙飞翼，一起空中漫步！家长可与孩子协力踩动踏板飞向高空。', 23.00132, 113.3240),
    ('p_wonder_fleet', '奇妙车队', 0.9, 99, '0.9米以上', '10:30–20:00', '开着小拖头卡车，在丛林中游历猎奇。', 23.00085, 113.32485),
    ('p_candy_defense', '糖果保卫战', 1.0, 99, '1米以上', '11:00–20:00', '缤纷糖果主题射击互动游乐，亲子一起组队闯关。', 23.00175, 113.3251),
    ('p_fly_tiger', '飞虎队', 0.9, 99, '0.9米以上', '10:00–20:30', '加入小小飞虎队，赶快登机出发！', 23.0014, 113.3249),
    ('p_air_police', '空中警察', 1.05, 99, '1.05米以上', '10:00–20:30', '在空中巡逻，做一名神气的小警察。', 23.00095, 113.32565),
    ('p_little_chair', '小飞椅', 0.9, 1.2, '0.9–1.2米（专为小朋友设计的身高段）', '09:30–21:00', '享受飞翔的快乐！儿童专属旋转小飞椅。', 23.00115, 113.32535),
    ('p_mini_plane', '迷你飞行器', 0.9, 1.4, '0.9–1.4米', '09:30–21:00', '坐着神奇的小飞机，在空中翱翔。', 23.00065, 113.32465),
    ('p_mini_pirate', '迷你海盗船', 0.9, 99, '0.9米以上', '09:30–21:00', '外面坐上豪华的战舰，乘风破浪（儿童温和版）。', 23.0012, 113.32485),
    ('p_little_horse', '旋转小木马', 1.05, 99, '1.05米以上', '09:30–21:00', '骑上可爱的木马，进入童话世界。', 23.0015, 113.32475),
]
for id, name, minH, maxH, ht, oh, desc, lat, lon in carnival_small:
    p_ride(id, name, '欢乐嘉年华', lat, lon, minH, maxH, ht, oh, desc, mode='approx', thrill=1 if minH<=1.0 else 2, duration='约10–20分钟',
           tags=['亲子', '儿童', '欢乐嘉年华'], model={'type': 'kiddie_ride', 'color': (0xff6b6b if int(hash(id).real if False else sum(ord(c) for c in id)) % 2 else 0x38bdf8)})

# 丛林探险
p_ride('p_pegasus', '飞马家庭过山车', '丛林探险', 23.001011, 113.322482, 1.0, 99,
       '1米以上（1–1.3米儿童需家长陪同）', '10:00–21:00',
       '充满欢乐及尖叫，特别适合1米以上儿童及从未乘坐过山车的新手玩家！轨道穿梭在绿野之间，刺激度友好。支持优先通行。',
       priorityPass=True, thrill=3, duration='约30–45分钟', tags=['亲子过山车', '新手友好', '丛林探险', '快趣达'],
       ref_title='飞马家庭过山车',
       model={'type': 'family_coaster'}, ref_park='paradise')

p_ride('p_stellar_war', '星际决战', '丛林探险', 23.001781, 113.322570, 0, 99,
       '手抱婴儿除外（无身高硬门槛，幼儿需能独立乘坐座椅）', '11:00–20:45（每15分钟一场）',
       '好莱坞视觉团队打造未来世界，全球原创360°超大不规则环形矩阵荧幕！星际飞船已经出航，开启沉浸式宇宙冒险模式。',
       priorityPass=True, thrill=3, duration='约20–30分钟（按场次）', tags=['室内', '4D影院', '星际', '避雨', '快趣达'],
       ref_title='星际决战', showTimes=['11:00–20:45 每15分钟一场'], model={'type': 'theatre', 'color': 0x1e3a8a})

p_ride('p_4d_cinema', '四维影院', '丛林探险', 23.002191, 113.323494, 0, 99,
       '手抱婴儿除外', '11:30–20:30（每30分钟一场）',
       '视觉盛宴，极致4D观影体验！配合动感座椅、风雾与特效，适合午后歇脚避暑避雨。',
       priorityPass=False, thrill=2, duration='约20–30分钟（每半小时一场）', tags=['室内', '4D', '避雨', '亲子'],
       ref_title='四维影院', showTimes=['11:30–20:30 每30分钟一场'], model={'type': 'theatre', 'color': 0x0f766e})

p_ride('p_bounce_car', '蹦跳车', '丛林探险', 23.00145, 113.32255, 0.9, 99,
       '0.9米以上（1–1.2米儿童需家长陪同）', '11:00–19:00',
       '坐着跳跃不定的战车，仿佛在崎岖不平的战场上奔驰。',
       thrill=2, duration='约15–20分钟', tags=['亲子', '丛林探险'], ref_title='蹦跳车', mode='approx', model={'type': 'kiddie_ride', 'color': 0x84cc16})

p_ride('p_lanruo', '梦回兰若', '丛林探险', 23.00172, 113.3230, 1.0, 99,
       '1米以上（1–1.2米儿童需家长陪同）', '11:00–21:00',
       '踏入荒寺，倩影幽魂徘徊。小倩低语，树妖逼近……中式志怪沉浸式惊悚体验馆，胆小慎入！',
       thrill=3, duration='约15–20分钟', tags=['鬼屋', '惊悚', '室内', '丛林探险'],
       mode='approx', model={'type': 'haunted_house'})

add_poi('p_stunt_theatre', '特技剧场', 'show', 'paradise', '丛林探险', 23.000605, 113.320969, mode='exact',
        openHours='今日演出：14:15 / 18:00（《异世风暴》）',
        description='丛林探险的大型特技表演场，今日上演惊险大片级实景特技《异世风暴》，飞车、爆破与打斗场面震撼。',
        showTimes=['14:15 异世风暴', '18:00 异世风暴'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        tags=['演出', '特技', '剧场'], model={'type': 'theatre', 'color': 0x92400e})

add_poi('p_central_stage', '中央演艺广场', 'show', 'paradise', '中心广场', 23.002069, 113.325362, mode='snap',
        openHours='巡游路线节点（今日 15:15 幻世界嘉年华大巡游、20:00 超级动物机甲大巡游途经巡游路段）',
        description='欢乐世界中心演艺广场，是日间《幻世界嘉年华大巡游》（15:15）与夜间《超级动物机甲大巡游》（20:00）观赏氛围最热烈的核心区域之一。',
        showTimes=['15:15 幻世界嘉年华大巡游（巡游路段）', '20:00 超级动物机甲大巡游（巡游路段）'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        tags=['巡游', '打卡', '广场'], model={'type': 'plaza_decor'})

# 改造/停运提示类POI（帮助游客避坑）
add_poi('p_vertical_coaster', '垂直过山车（升级改造中）', 'landmark', 'paradise', '垂直过山车区', 22.99961, 113.32321, mode='exact',
        status='renovation', openHours='暂停营运（2025年12月21日起升级改造，恢复时间另行公告）',
        description='曾经的“全球过山车之王”、标志性的60米垂直俯冲地标。根据官方公告，自2025年12月21日起进行拆除式升级改造并停止对客营运。3D场景保留其经典轮廓与周边施工围蔽供地标辨认，请勿靠近施工围挡。',
        tips=['升级改造期间停止对客营运，恢复时间另行公告', '施工区域设有围蔽，请远离施工现场', '想坐过山车推荐马戏过山车、火箭过山车、弹射过山车'],
        narration_text='垂直过山车自2025年12月21日起进行拆除式升级改造，目前暂停对客营运。现场设有施工围蔽，请大家远离施工区域。您可以到奇幻马戏村体验新的招牌马戏过山车！',
        tags=['升级改造', '地标', '停运提醒'], model={'type': 'vertical_coaster_wip'})

add_poi('p_10loop', '十环过山车旧址（已停运拆除）', 'landmark', 'paradise', '园区北侧', 23.0026, 113.3258, mode='approx',
        status='closed_long', openHours='已于2025年12月8日起正式停运拆除',
        description='陪伴游客多年的经典十环过山车已于2025年12月8日起正式停止接待游客并拆除。新区域“奇幻马戏村”已全新开放，带来了马戏过山车等新一代游乐设备。',
        tips=['十环过山车已停运拆除，不要按旧攻略跑空', '原区域附近已升级为全新奇幻马戏村主题区'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画', tags=['停运', '攻略提醒'], approx=True)

add_poi('p_jungle_rapids_closed', '急流勇进（已停止营运）', 'ride', 'paradise', '丛林探险', 23.000676, 113.32302, mode='exact',
        status='closed_long', openHours='自2025年3月14日起停止营运', height='—',
        description='官网检修公告显示急流勇进自2025年3月14日起停止营运。想玩全新水上冲击项目，请前往2025年底全新开放的“超级激流”！',
        tips=['急流勇进已停运，替代推荐：超级激流（2025年12月新开放）'],
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画', tags=['停运', '水上'])

p_ride('p_vintage_car', '欢乐老爷车', '南门片区', 22.999052, 113.321679, 0.0, 99,
       '以现场公示为准（儿童需成人陪同）', '以现场公示为准',
       '复古敞篷老爷车巡游观光，悠闲穿行在园区街道，适合带长辈和小朋友轻松代步赏景。',
       thrill=1, duration='约10分钟', tags=['观光', '老爷车', '悠闲'], ref_title=None, model={'type': 'kiddie_ride', 'color': 0xef4444})

# Dining Paradise (verified OSM & legend)
add_poi('p_coco_rest', '椰林餐厅', 'dining', 'paradise', '欢乐嘉年华', 23.001797, 113.324229,
        openHours='以园区当日餐饮营业时段为准（通常为午餐至晚餐时段）',
        description='欢乐世界口碑主题餐厅！提供地道粤式滋味咸香鸡、东南亚泰式风情沙拉以及现烤德克萨斯牛柳等，环境和口味都很适合家庭聚餐。',
        ref_title=None, photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        tips=['情侣游与家庭游官网攻略高频推荐餐厅', '午餐高峰约12:00–13:00可稍微错峰'],
        tags=['餐厅', '粤菜', '午餐'], model={'type': 'restaurant', 'color': 0xd97706}, ref_park='paradise')
# Attach official restaurant photo from foodshopping cards later? use photo from paradise page if desired.

for did, dname, lat, lon in [
    ('p_castle_rest', '古堡餐厅', 23.00295, 113.3235),
    ('p_qijing_rest', '奇境餐厅', 23.00375, 113.3262),
    ('p_island_rest', '夏威夷餐厅', 23.00185, 113.3265),
    ('p_tribe_rest', '部落茶餐厅', 23.0011, 113.3241),
]:
    add_poi(did, dname, 'dining', 'paradise', '主题餐饮', lat, lon, mode='snap',
            openHours='以现场公示为准', description=f'位于{zone_name if False else "欢乐世界园区"}内的主题餐饮点「{dname}」，提供快餐、套餐与小食补给，游玩间隙补充能量很方便。园内也可购买吉事果、飞椅外卖等特色小食。',
            photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画', tags=['餐饮', '午餐', '补给'],
            model={'type': 'restaurant', 'color': 0xb45309})

# ================= SAFARI (野生动物世界) =================
add_poi('s_gate_north', '野生动物世界北门（推荐首选）', 'gate', 'safari', '北门区', 23.009179, 113.310704, mode='exact',
        openHours='9:30–18:00（12月营业时间；北门区9:30–18:00）',
        description='野生动物世界最经典的入园口！北门进入后不远处就是小火车乘车站，官方推荐“先坐小火车游览乘车区，再一路向南游览步行区”的黄金路线从这里开始。北门外广场设有自助寄存柜与接驳车站。',
        openHoursShort='9:30–18:00',
        tips=['建议开门前15–20分钟抵达，第一批坐小火车避开长队', '北门区9:30开放，青龙百虎区10:15、中心区10:30陆续开放', '北门外广场有自助寄存柜（小柜10元/前2小时起）'],
        narration_text='这里是野生动物世界北门，也是我最推荐的入口。进门后先去坐免费小火车，上午动物最活跃。北门九点三十分开放，小火车九点三十分到十六点三十分运行。',
        tags=['北门', '入口', '小火车', '寄存'], model={'type': 'safari_gate', 'color': 0x15803d})

add_poi('s_gate_south', '野生动物世界南门', 'gate', 'safari', '南门区', 23.001470, 113.315404, mode='exact',
        openHours='9:30–18:00',
        description='靠近熊猫乐园、火烈鸟与地铁穿梭巴士方向的南门入口。若你想错峰直奔熊猫或打车/接驳车直达，南门也很方便。南门外广场同样有寄存柜。',
        tips=['南门靠近火烈鸟、非洲森林和熊猫主题餐厅', '从南门入园可先逛南门区，再坐缆车或向北游览'],
        tags=['南门', '入口', '寄存'], model={'type': 'safari_gate', 'color': 0x166534})

add_poi('s_gate_west', '野生动物世界西门（出口）', 'gate', 'safari', '西门片区', 22.997772, 113.311493, mode='snap',
        openHours='以现场指引为准', mode_note='OSM标注为西门出口节点（距主园区南侧道路较近）',
        description='园区西侧出入口标识点。大多数游客选择北门进南门出或南门进北门出的不走回头路路线，西门多用于特定方向离园。',
        tips=['规划主游线建议优先北门/南门进出，接驳车班次更密'], tags=['西门', '出口'], model={'type': 'safari_gate_small'})

add_poi('s_train_station', '小火车乘车游览（北门站）', 'animal', 'safari', '北门区', 23.009673, 113.309187, mode='exact',
        openHours='9:30–16:30（小火车；自驾游览区9:30–16:30，16:30最后进入）',
        height='无身高限制（儿童须由成人监护）',
        description='长隆招牌体验之一！免费乘坐复古观光小火车，约30分钟穿越五大洲风格的乘车游览区，近距离邂逅斑马、长颈鹿、大象、羊驼、羚羊以及狮子、老虎、黑熊等猛兽。小火车中途不停车。园区亦支持自驾车游览（需另购自驾车票并先游玩自驾区再入步行区）。',
        duration='约30分钟（不含排队）', thrill=2, tags=['必玩', '免费', '小火车', '动物', '亲子', '招牌'],
        showTimes=['运行时间 9:30–16:30'],
        tips=['上午动物更活跃，且避开下午排队高峰', '中途不停车，坐稳扶好，切勿将头手伸出车外或投喂', '想自驾需购买自驾车票，并按“先自驾区、后步行区”顺序入园'],
        narrationAudio='assets/jimeng/narration/safari_train.mp3',
        narration_text=narration_map['safari_train'],
        photos=[], model={'type': 'train_station'})

add_poi('s_cable_loop', '空中缆车（环园线/天鹅湖线）', 'animal', 'safari', '空中缆车系统', 23.002905, 113.312968, mode='exact',
        openHours='10:30–17:00（今日缆车运行时段；站点：天鹅湖站 / 熊猫乐园站 / 非洲草原站）',
        height='适合1.2米及以上宾客；10岁以下儿童需成人陪同；体重>158公斤不可参玩',
        description='免费高空俯瞰动物的独特视角！空中缆车分「环园线」（熊猫乐园站→东非草原→天鹅湖→熊猫乐园，全程约30分钟）和「天鹅湖线」（熊猫乐园站↔天鹅湖站），低空掠过湖泊与草原，从空中邂逅长颈鹿群与火烈鸟。站点有“快趣达”优先通行服务（参考单项80元、多项210元，以现场公示为准）。',
        duration='环园线约30分钟', thrill=1, priorityPass=True, tags=['必玩', '缆车', '免费', '俯瞰', '招牌', '快趣达'],
        narrationAudio='assets/jimeng/narration/safari_cable.mp3', narration_text=narration_map['safari_cable'],
        ref_title='空中缆车', ref_park='safari',
        tips=['缆车10:30才开始运行，比园区开门晚1小时，别一早跑来排队', '环园线风景最全，天鹅湖线跨越天鹅湖与鸳鸯湖最浪漫', '腿脚累了乘缆车代步兼赏景最划算'],
        model={'type': 'cable_station_main'})

# Cable other stations as service POIs
add_poi('s_cable_swan_st', '空中缆车·天鹅湖站', 'transport', 'safari', '北门区/天鹅湖', 23.010299, 113.308678, mode='exact',
        openHours='10:30–17:00', height='1.2米及以上（10岁以下需陪同）',
        description='位于北门西侧天鹅湖旁的缆车站，可乘天鹅湖线前往熊猫乐园站或换环园线。快趣达售卖点在缆车天鹅湖站入口旁。',
        photos=['assets/photos/s_cable_loop_1.jpg'], tags=['缆车', '车站'], model={'type': 'cable_station'})
add_poi('s_cable_savanna_st', '空中缆车·非洲草原站', 'transport', 'safari', '中心西部', 23.003394, 113.305844, mode='exact',
        openHours='10:30–17:00', height='1.2米及以上（10岁以下需陪同）',
        description='环园线中途站，俯瞰非洲草原动物群的核心位置，也是前往百虎山、长颈鹿区域的空中驿站。',
        photos=['assets/photos/s_cable_loop_1.jpg'], tags=['缆车', '车站'], model={'type': 'cable_station'})

add_poi('s_panda_land', '熊猫乐园（看大熊猫推荐）', 'animal', 'safari', '熊猫乐园片区', 23.00265, 113.31185, mode='snap',
        openHours='中心区 10:30–18:00（萌帅酷乐园游乐设施多为11:00/11:30–17:30）',
        description='国宝大熊猫的欢乐家园，可近距离观赏憨态可掬的大熊猫啃竹子、爬树与打滚。注意区分：熊猫乐园片区正常开放，而“熊猫村”展区目前暂停开放（见熊猫村公告）。周边还有萌帅酷乐园（疯狂小屋、风筝飞人、小蜜蜂、迷你摩天轮、茶壶火车，部分设施今日11:00–17:30开放）与4D影院。',
        ref_title='熊猫乐园', ref_park='safari',
        narrationAudio='assets/jimeng/narration/panda_zone.mp3', narration_text=narration_map['panda_zone'],
        tips=['看熊猫请认准“熊猫乐园”，不要跑错到暂停开放的熊猫村', '小秋千、桑巴气球（动物世界内同名儿童设施）今日暂停', '小蜜蜂遇巡游15:30关闭，茶壶火车遇巡游16:00关闭'],
        tags=['必玩', '大熊猫', '萌帅酷', '亲子'], model={'type': 'panda_pavilion'})

add_poi('s_panda_village', '熊猫村展区（暂停开放）', 'animal', 'safari', '中心区附近', 23.003059, 113.310497, mode='exact',
        status='paused_today', openHours='自2026年5月17日起暂停开放（以园区最新公告为准）',
        description='根据长隆野生动物世界官方2026年5月17日发布的《关于熊猫村展区暂停开放的通知》，熊猫村展区暂停开放。官方提示：观看大熊猫的游客请移步至开放的熊猫乐园展区，或乘坐空中缆车观赏。',
        ref_title=None, narrationAudio='assets/jimeng/narration/panda_zone.mp3',
        narration_text=narration_map['panda_zone'],
        tips=['当前暂停开放，请勿跑空', '看熊猫替代点：熊猫乐园（导航约5分钟步行）、空中缆车熊猫乐园站'],
        tags=['暂停开放', '公告', '熊猫村'], model={'type': 'closed_pavilion'})

add_poi('s_koala', '考拉园', 'animal', 'safari', '考拉广场片区', 23.003678, 113.309464, mode='exact',
        openHours='中心区 10:30–18:00',
        description='保育着北半球颇具规模的考拉大家族、八代同堂的考拉园！圆滚滚的考拉抱着桉树睡觉、吃树叶的模样萌化人心。这里还有专业的考拉科普讲解与“考拉小小保育员”研学课堂。',
        ref_title='考拉园', ref_park='safari',
        narrationAudio='assets/jimeng/narration/koala_zone.mp3', narration_text=narration_map['koala_zone'],
        duration='约30–40分钟', tags=['必玩', '考拉', '萌宠', '拍照'],
        tips=['上午或喂食时段更容易看到清醒的考拉', '请勿开闪光灯或大声喧哗'],
        model={'type': 'koala_pavilion'})

add_poi('s_tiger_hill', '百虎山（白虎跳水）', 'animal', 'safari', '青龙百虎区', 23.005647, 113.309900, mode='exact',
        openHours='青龙百虎区 10:15–18:00；白虎跳水今日场次：11:20，以及12:30–16:30每半小时一场',
        description='放养众多孟加拉虎与珍稀白虎的“百兽之王”领地，可隔着观景玻璃看猛虎踱步、戏水。重头戏“白虎跳水”让白虎腾空扑食，水花四溅，惊险又好看！',
        showTimes=['11:20 白虎跳水', '12:30–16:30 每半小时一场 白虎跳水'],
        ref_title='百虎山', ref_park='safari',
        narrationAudio='assets/jimeng/narration/tiger_mountain.mp3', narration_text=narration_map['tiger_mountain'],
        tags=['必玩', '白虎', '老虎', '表演'], model={'type': 'tiger_mountain'})

add_poi('s_giraffe', '长颈鹿广场', 'animal', 'safari', '中心区/长颈鹿片区', 23.003716, 113.308466, mode='exact',
        openHours='中心区 10:30–18:00',
        description='与长颈鹿零距离见面的明星广场！可以购买树枝亲手投喂高挑温柔的长颈鹿，拍下它们伸长脖子卷走树叶的可爱瞬间。空中缆车也穿行在附近草原上空。',
        ref_title='长颈鹿广场', ref_park='safari',
        narrationAudio='assets/jimeng/narration/giraffe_safari.mp3', narration_text=narration_map['giraffe_safari'],
        tags=['必玩', '长颈鹿', '喂食', '拍照', '亲子'],
        tips=['投喂树叶需另行付费购买（请使用园区官方饲料，勿自带食物投喂）', '投喂时举稳树枝，小心长颈鹿的舌头和口水哦'],
        model={'type': 'savanna_shelter'})

add_poi('s_elephant', '亚洲象园（大象传奇）', 'animal', 'safari', '中心区', 23.002024, 113.309851, mode='exact',
        openHours='中心区 10:30–18:00；《大象传奇》今日场次：12:30 / 15:00',
        description='可以看到亚洲象家族三代同堂温馨生活的大型展区。每天上演的《大象传奇》科普剧场展示大象的聪明才智与自然行为，科普又有趣。',
        showTimes=['12:30 大象传奇', '15:00 大象传奇'],
        ref_title='亚洲象园', ref_park='safari',
        narration_text='亚洲象园生活着三代同堂的大象家族。今天大象传奇科普剧场在十二点半和下午三点演出。也可以了解园区正规的投喂体验。',
        tags=['大象', '剧场', '科普', '亲子'], model={'type': 'elephant_habitat'})

add_poi('s_jurassic', '侏罗纪森林（青龙山）', 'animal', 'safari', '青龙山片区', 23.007834, 113.309073, mode='exact',
        openHours='青龙百虎区 10:15–18:00',
        description='隐藏在青龙山雨林中的恐龙秘境！仿真恐龙模型配合声光、喷水与雾气特效，瞬间穿越回史前白垩纪，还有“时空隧道”里的巨型恐龙等你发现。',
        ref_title='侏罗纪森林', ref_park='safari',
        narrationAudio='assets/jimeng/narration/jurassic.mp3', narration_text=narration_map['jurassic'],
        tags=['恐龙', '亲子', '丛林', '探险'], model={'type': 'jurassic_gate'})

add_poi('s_rainforest', '雨林仙踪', 'animal', 'safari', '青龙山片区', 23.006067, 113.308209, mode='exact',
        openHours='青龙百虎区 10:15–18:00',
        description='沿着木栈道深入亚马逊与东南亚风格的立体雨林，邂逅猴类、鸟类与丛林小精灵，绿意盎然、空气清新。',
        ref_title='雨林仙踪', ref_park='safari',
        tags=['雨林', '猴子', '徒步'], model={'type': 'jungle_boardwalk'})

add_poi('s_happy_forest', '快乐森林（动物表演）', 'show', 'safari', '青龙山片区', 23.006290, 113.309134, mode='exact',
        openHours='今日场次：11:10 / 12:10 / 14:10 / 16:10 / 17:10',
        description='青龙山的户外森林剧场，“快乐森林”集结多种灵巧可爱的动物明星，展示它们与生俱来的生存本领与趣味互动。',
        showTimes=['11:10 快乐森林', '12:10 快乐森林', '14:10 快乐森林', '16:10 快乐森林', '17:10 快乐森林'],
        ref_title='丛林发现', ref_park='safari',
        tags=['演出', '动物表演', '亲子'], model={'type': 'amphitheatre'})

add_poi('s_swan_lake', '天鹅湖（鹈鹕飞翔）', 'animal', 'safari', '天鹅湖片区', 23.007386, 113.311456, mode='snap',
        openHours='鹈鹕飞翔今日场次：9:45 / 10:30 / 11:30 / 13:30 / 14:30 / 16:30 / 17:00 / 17:30',
        description='园区北部宁静的生态湖泊，栖息着优雅的黑天鹅、白天鹅与大群鹈鹕。定时上演的“鹈鹕飞翔”名场面让成群的鹈鹕掠过湖面，是摄影爱好者的天堂，也是空中缆车天鹅湖线的必经美景。',
        showTimes=['9:45 鹈鹕飞翔', '10:30 鹈鹕飞翔', '11:30 鹈鹕飞翔', '13:30 鹈鹕飞翔', '14:30 鹈鹕飞翔', '16:30 鹈鹕飞翔', '17:00 鹈鹕飞翔', '17:30 鹈鹕飞翔'],
        narrationAudio='assets/jimeng/narration/swan_lake.mp3', narration_text=narration_map['swan_lake'],
        photos=['assets/photos/s_cable_loop_2.jpg'], tags=['天鹅湖', '鹈鹕', '拍照', '湖景'], model={'type': 'swan_lake_deck'})

add_poi('s_flamingo', '火烈鸟岛（南门）', 'animal', 'safari', '南门区', 23.000992, 113.314542, mode='exact',
        openHours='南门区 9:30–18:00',
        description='南门出口方向的一片火红仙境！成群的火烈鸟单腿伫立或低头觅食，粉红羽毛在绿树碧水映衬下超级上镜。',
        tags=['火烈鸟', '拍照', '粉色'], model={'type': 'flamingo_pond'})

add_poi('s_komodo', '科莫多龙展馆', 'animal', 'safari', '珍稀动物片区', 23.0052, 113.3080, mode='approx',
        openHours='以园区现场公告为准（通常随中心区开放）',
        description='长隆近年热门的明星爬行动物展区——“科莫多龙”！近距离观察世界上现存最大的蜥蜴，了解这种史前气息浓厚的神奇物种。',
        ref_title='科莫多龙', ref_park='safari',
        tags=['科莫多龙', '爬虫', '热门'], model={'type': 'reptile_house'}, approx=True)

add_poi('s_4d_cinema', '野生动物世界4D影院', 'show', 'safari', '南门区', 23.0035, 113.3128, mode='snap',
        openHours='10:30–16:00，17:00–17:30（逢整点、半点一场，南门区）',
        height='按影院现场要求（幼儿需成人陪同）',
        description='在南门区歇脚看一场沉浸式4D动画短片，动感座椅、泡泡与特效让孩子们惊喜连连。注意区分：正常开放的是南门区4D影院，而花果山旁的“4D舞台”仍在升级改造暂停开放中。位置为片区示意，具体门址以现场路标为准。',
        showTimes=['10:30–16:00 逢整点、半点一场', '17:00–17:30 逢整点、半点一场'],
        tags=['4D影院', '室内', '休息', '亲子'], approx=True, model={'type': 'theatre', 'color': 0x16a34a})

add_poi('s_parade_30th', '相伴三十庆典大巡游（16:30）', 'show', 'safari', '南门区巡游路线', 23.0024, 113.3135, mode='snap',
        openHours='今日演出：16:30（相伴三十庆典大巡游）',
        description='野生动物世界周年庆特别主题活动——“相伴三十庆典大巡游”！盛装花车、可爱的动物角色与演职人员沿巡游路线欢乐登场，是下午离园前不可错过的氛围时刻。',
        showTimes=['16:30 相伴三十庆典大巡游'],
        tags=['巡游', '周年庆', '演出'], model={'type': 'plaza_decor'}, approx=True)

add_poi('s_safari_dining_panda', '熊猫餐厅', 'dining', 'safari', '熊猫乐园旁', 23.002056, 113.311284, mode='exact',
        openHours='以餐厅当日营业为准（午餐高峰建议11:30前或13:00后前往）',
        description='紧邻熊猫展区的热门主题餐厅，可以一边享用套餐一边观赏可爱的大熊猫（套餐参考价约七八十元起，丰俭由人，以现场菜单为准）。',
        photos=['assets/photos/s_panda_land_1.jpg'], photo_kind='官网实拍',
        tips=['靠窗能看到熊猫的位置非常抢手，建议错峰或早到', '野生动物世界内消费均可微信/支付宝支付'],
        tags=['餐厅', '熊猫', '午餐'], model={'type': 'restaurant', 'color': 0x15803d})

add_poi('s_safari_dining_koala', '考拉食街', 'dining', 'safari', '考拉园旁', 23.002561, 113.309664, mode='exact',
        openHours='以现场公示为准',
        description='考拉园旁的美食小街，集合多种中西简餐、小食和饮品，适合逛到中午快速解决一餐。',
        photos=['assets/photos/s_panda_land_1.jpg'], photo_kind='官网实拍', tags=['餐饮', '小食'], model={'type': 'restaurant', 'color': 0x65a30d})

add_poi('s_mei_zhu_kart', '妹猪卡丁车（骐骥天地）', 'ride', 'safari', '中心区', 23.0034, 113.3102, mode='snap',
        openHours='10:30–17:30（今日）', height='以现场身高及年龄规定为准',
        description='动物世界中心区的人气亲子卡丁车项目，名字来自可爱的动物宝宝“妹猪”，带孩子体验一把小小赛车手的快乐。',
        tags=['卡丁车', '亲子', '另付费参考'], model={'type': 'kiddie_ride', 'color': 0xf97316})

add_poi('s_flower_fruit_closed', '花果山展区（升级改造中）', 'animal', 'safari', '花果山片区', 23.005492, 113.311854, mode='exact',
        status='renovation', openHours='自2026年9月13日起升级改造暂停开放',
        description='根据官方公告，自2026年9月13日起花果山展区与4D舞台进行升级改造并暂停开放。附近的猕猴/猴群观赏请以现场开放区域指引为准。',
        tags=['暂停开放', '升级改造'], model={'type': 'closed_pavilion'})

# ================= CIRCUS (长隆国际大马戏) =================
add_poi('c_main_hall', '长隆国际大马戏剧场', 'show', 'circus', '大马戏片区', 23.005993, 113.325804, mode='exact',
        openHours='今日（12月26日）两场：16:30开演（15:00验票）、19:30开演（18:25验票）；常规单日场19:30开演（17:00验票/开园17:00），正门游客服务中心9:00–21:30',
        height='一人一座一票制（所有人均需购票）；未满3周岁或1米以下婴幼儿不建议入场，坚持入场需购儿童票',
        description='享誉全球的国际马戏殿堂！汇聚多国顶尖马戏艺术家，融合高空杂技、魔术、滑稽小丑、摩托特技与美轮美奂的舞美特效。热门剧目包括《环球飞车》《风火轮》《时空幻影》《流光梦舞》《盛典狂欢》《哈比登陆》《摄影小分队》等。普通座不对号入座、先到先得；贵宾/VIP/一等座按座位号对号入座。',
        showTimes=['第一场 16:30（15:00开始验票）', '第二场 19:30（18:25开始验票）'],
        narrationAudio='assets/jimeng/narration/circus_intro.mp3', narration_text=narration_map['circus_intro'],
        tags=['必看', '大马戏', '演出', '夜生活', '亲子'], model={'type': 'circus_dome'},
        url='https://www.chimelong.com/gz/circus/')

# Add circus acts detail info into showTimes/tips & photos from official play images
circus_photo_url = (detail_img_map.get(('circus', '环球飞车')) or [''])[0]
if circus_photo_url:
    download_tasks.append((circus_photo_url, 'c_main_hall_1'))
    poi_index['c_main_hall']['photos'] = [{'src': 'c_main_hall_1', 'kind': '官网剧目实拍'}]
poi_index['c_main_hall']['tips'] = [
    '普通座先到先得，想坐中间前排建议验票开始后尽早入场',
    '演出期间禁用闪光灯、自拍杆，未经允许禁止录像',
    '一人一票一座，马戏无免票儿童（未满3岁或1米以下也不建议带入场）',
    '剧场禁用儿童安全绳；未满16周岁需16岁以上成人陪同'
]
poi_index['c_main_hall']['narrationExtraAudio'] = 'assets/jimeng/narration/circus_shows.mp3'

add_poi('c_carnival_pets', '马戏嘉年华与萌宠乐园', 'animal', 'circus', '大马戏外广场', 23.0055, 113.3252, mode='snap',
        openHours='观演日开园时段开放（以现场安排为准）',
        description='不用等开场！大马戏剧场外就有缤纷的马戏嘉年华主题装置（复古马车、骑士机车、奇幻戏服）供拍照打卡，还有“萌宠乐园”可以邂逅黑鼻羊、红鹮、鹈鹕、鹦鹉与猫头鹰并体验互动投喂。',
        photos=[{'src': 'c_main_hall_1', 'kind': '官网剧目实拍'}],
        tags=['马戏', '萌宠', '打卡', '免费区域'], model={'type': 'circus_carnival'})

# ================= WATER PARK (长隆水上乐园) =================
wp_common_tip = '目前为冬季，2026年水上乐园玩水经营期已结束。官网显示跨年冬季“广州长隆互动游戏嘉年华音乐盛典”部分活动区域（凭特定午后票）在16:00后开放，普通门票不含该权益；玩水项目请期待明年开园。'
add_poi('w_gate_main', '长隆水上乐园正门', 'gate', 'water', '水上乐园正门', 23.0011, 113.3194, mode='snap',
        status='season_closed', openHours='2026年玩水经营期已结束（冬季闭园，明年盛大开园再会）',
        description='长隆水上乐园是连续多年蝉联“全球入园人数最多水上乐园”的世界级水上王国，拥有70多套顶级玩水设备。' + wp_common_tip,
        narrationAudio='assets/jimeng/narration/waterpark_intro.mp3', narration_text=narration_map['waterpark_intro'],
        photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
        tags=['水上乐园', '季节闭园', '正门'], model={'type': 'gate', 'w': 24, 'h': 10, 'color': 0x0ea5e9})

add_poi('w_gate_east', '水上乐园东门', 'gate', 'water', '水上乐园东侧', 23.0046, 113.3214, mode='snap',
        status='season_closed', openHours='2026年玩水经营期已结束',
        description='靠近长隆酒店与欢乐世界一侧的水上乐园东门。冬季玩水设施闭园期间，可在此辨认水上乐园片区方位。' + wp_common_tip,
        photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
        tags=['东门', '水上乐园'], model={'type': 'gate', 'w': 20, 'h': 9, 'color': 0x0284c7})

# Big 3 water rides with custom models
for wid, wname, minH, desc, lat, lon, mtype, ref_t in [
    ('w_funnels', '风暴双响炮', 1.3, '2025年重磅升级的国际三大巅峰玩水设备之一！由两个直径达18米的大喇叭滑道组成，中间由世界大直径透明玻璃钢滑道相连。从高达33米（相当于12层楼）的出发平台俯冲，以40公里/小时在高空回旋摆荡！', 23.0055, 113.3185, 'water_funnel', '风暴双响炮'),
    ('w_surfboards', '冲天双浪板', 1.3, '与风暴双响炮合用33米出发平台！玩家先经过超级螺旋滑道加速，再冲入两个超大冲浪板区域，体验如滑行在十米巨浪之巅的腾空快感。', 23.0054, 113.3197, 'water_funnel', '冲天双浪板'),
    ('w_magnet_coaster', '磁力炮水上过山车', 1.3, '采用先进磁流体（线性电机）技术驱动！浮阀从零加速到48公里/小时，在最高21米、全长440米的缤纷彩色滑道上飞驰，全程6段磁流体电机反复推动加速提升，是同类滑道中最大的磁流体水上游乐设施。', 23.0034, 113.3183, 'water_coaster', '磁力炮水上过山车'),
]:
    add_poi(wid, wname, 'ride', 'water', '巅峰玩水区', lat, lon, mode='approx',
            status='season_closed', openHours='冬季玩水季闭园（明年开园后运营）',
            height='水上项目通用要求：身高一般1.3–2.1米、体重30–100公斤（具体以设施入口规定为准）；泳衣参玩',
            description=desc + ' 当前冬季闭园，3D模型供你提前云游欣赏其壮观造型。',
            ref_title=ref_t, ref_park='water',
            tags=['水上乐园', '世界级', '刺激', '季节闭园'], model={'type': mtype})

for wid, wname, lat, lon, ref_t in [
    ('w_wave_pool', '超级造浪池', 23.0043, 113.3196, '超级造浪池'),
    ('w_lazy_river', '漂流河历险', 23.0042, 113.3205, '漂流河历险'),
    ('w_rocking_wheel', '摇滚巨轮', 23.0049, 113.3204, '急驰滑道'),
    ('w_racing_slide', '急驰滑道', 23.0033, 113.3192, '急驰滑道'),
    ('w_vertical_limit', '垂直极限', 23.0062, 113.3192, '垂直极限'),
    ('w_family_slide', '合家欢滑道', 23.0024, 113.3201, '合家欢滑道'),
    ('w_kids_water', '奇妙亲子水城', 23.0023, 113.3188, '奇妙亲子水城按摩池'),
]:
    add_poi(wid, wname, 'ride', 'water', '水上乐园', lat, lon, mode='approx',
            status='season_closed', openHours='冬季闭园（明年玩水季开放）',
            height='参玩水上游乐区域须穿泳衣；12岁以下或身高1.5米以下儿童须穿浮力衣游玩',
            description=(('连续多年的经典王牌设施。' if wname in ('超级造浪池','摇滚巨轮') else '长隆水上乐园人气玩水设施。') + ' 目前冬季经营期已结束，设备检修休整中，明年开园再相见。'),
            ref_title=ref_t, ref_park='water', tags=['水上乐园', '季节闭园'], model={'type': 'water_pool_feature'})

# ================= BIRDS PARK (飞鸟乐园，异地真实坐标) =================
B_BBOX_LON0, B_BBOX_LON1 = 113.2673, 113.2760
B_BBOX_LAT_TOP, B_BBOX_LAT_BOT = 23.0326, 23.0251
def birds_ll(fx, fy):
    lon = B_BBOX_LON0 + (B_BBOX_LON1 - B_BBOX_LON0) * fx
    lat = B_BBOX_LAT_TOP - (B_BBOX_LAT_TOP - B_BBOX_LAT_BOT) * fy
    return lat, lon

birds_items = [
    ('b_gate', '长隆飞鸟乐园正门', 'gate', 0.77, 0.73, '9:30–18:00（截止入园时间参考17:00）',
     '长隆飞鸟乐园位于番禺会江/大石区域（真实坐标距主度假区约5公里），主园区外的独立主题公园。公共交通推荐地铁2号线“会江站”C出口出站换乘园区免费接驳车（车程约3–4分钟）。门票标准票¥100、优惠票¥70、青少年¥80（动物世界+飞鸟乐园2日套票¥380，以购票页为准）。',
     'birdspark', 'https://www.chimelong.com/gz/birdspark/'),
    ('b_swan_lake', '飞鸟天鹅湖（黑天鹅湖）', 'animal', 0.40, 0.89, '9:30–18:00',
     '飞鸟乐园南侧大片清澈湖面，成群黑天鹅与雏鹅自在游弋，景色宁静优美，进门不久就能看到。', 'birdspark', ''),
    ('b_boat', '乘船探索秘境', 'animal', 0.43, 0.12, '参考运营时段 11:00–17:00（以当天现场公告为准）',
     '乘游船、听讲解！穿梭在岛岛相连、树木茂盛的湿地水道中，近距离观赏来自世界五大洲30多种、近千只珍稀鸟类，科普导游为你揭秘原生态湿地趣闻。', '乘船探索秘境', ''),
    ('b_flamingo_island', '火烈鸟岛', 'animal', 0.70, 0.61, '9:30–18:00',
     '艳丽、成群结队的火烈鸟欢迎你的到来！粉红湖泊与鸟群相映，超级适合拍照，还可以了解火烈鸟保育员课程。', '火烈鸟岛', ''),
    ('b_red_ibis', '红鹮岛', 'animal', 0.70, 0.65, '9:30–18:00',
     '美洲红鹮浑身鲜红如霞，成群栖息在绿树碧水之间，是飞鸟乐园色彩最惊艳的展区之一。', '红鹮岛', ''),
    ('b_crane_bay', '仙鹤湾', 'animal', 0.48, 0.64, '9:30–18:00',
     '拥有丹顶鹤、白鹤、黑颈鹤等11种珍稀鹤类，湿地植物与动物融合的原生态栖息地，“鹤鹤有名”。', '仙鹤湾', ''),
    ('b_pelican_home', '鹈鹕之家', 'animal', 0.17, 0.14, '鹈鹕科普参考场次：12:30 / 15:00（以现场为准）',
     '大嘴鹈鹕的家！观察鹈鹕如何用巨大的喉囊捕鱼，还能在科普小课堂了解它们的趣事。', '花鸟世界', ''),
    ('b_hippo', '河马空间', 'animal', 0.16, 0.40, '9:30–18:00',
     '近距离观察憨态可掬的大河马泡澡、张血盆大口与潜水，陆上水下视角结合。', '河马空间', ''),
    ('b_crocodile', '鳄鱼岛', 'animal', 0.32, 0.39, '鳄鱼科普参考场次：13:00 / 15:00',
     '湖心小岛与浅滩上栖息着鳄鱼，保持安全距离观察这些古老爬行动物的霸主气场。', '河马空间', ''),
    ('b_nile_valley', '尼罗河谷', 'animal', 0.29, 0.20, '科普参考场次：13:30 / 16:00',
     '重现非洲尼罗河沿岸生态风貌的展区，珍稀水禽与爬行动物在此栖息。', '花鸟世界', ''),
    ('b_flower_bird', '花鸟世界', 'animal', 0.52, 0.24, '9:30–18:00',
     '花和鸟的世界！金刚鹦鹉、灰鹦鹉、大白鹭、鹰头鹦鹉、折衷鹦鹉就在你左右，色彩斑斓。', '花鸟世界', ''),
    ('b_kids_land', '儿童乐园', 'ride', 0.68, 0.36, '10:30–17:30（参考）',
     '专为孩子们打造的户外拓展与游乐天地，让小朋友在亲近自然之余尽情撒欢玩耍。', '儿童乐园', ''),
    ('b_elf_house', '奇妙精灵馆', 'animal', 0.78, 0.48, '9:30–18:00（室内场馆，雨天/酷暑首选）',
     '室内主题展馆，展示两栖爬行类、小型萌宠与神奇鸟类精灵，冬暖夏凉，也是研学小课堂的举办地。', '奇妙精灵馆', ''),
    ('b_breeding', '鸟类繁育中心', 'animal', 0.53, 0.81, '科普参考：象龟驿站10:00/14:00，其他以现场为准',
     '高精尖的鸟类繁育科普基地！透过观察窗了解鸟蛋孵化、胎心监测与珍稀雏鸟保育的全过程，感受生命诞生的奇妙。', '奇妙精灵馆', ''),
    ('b_tortoise', '象龟科普驿站', 'animal', 0.62, 0.69, '参考科普场次：10:00 / 14:00',
     '观察体型巨大的陆龟，了解象龟长寿的秘诀，感受慢节奏的生命力量。', '象龟科普驿站', ''),
    ('b_flying_show', '百鸟飞歌（王牌放飞表演）', 'show', 0.48, 0.38, '王牌放飞参考场次：11:30 / 15:30（具体以当天园区现场公告为准）',
     '飞鸟乐园最震撼的招牌表演！成百上千只鹭鸟、鹈鹕、红鹮、火烈鸟等成群结队从头顶飞过湖面，翅膀扑腾声响彻湿地，场面极其壮观，务必提前占好观景位。', '火烈鸟岛', ''),
    ('b_wetland_show', '湿地精灵与飞禽密码', 'show', 0.20, 0.65, '湿地精灵参考10:00/14:00；飞禽密码参考16:30',
     '生动有趣的湿地鸟类行为展示课堂，了解鸟类飞翔的奥秘、迁徙的智慧与保育知识。', '朱鹮森林', ''),
]
for bid, bname, bcat, fx, fy, oh, desc, ref_t, custom_url in birds_items:
    blat, blon = birds_ll(fx, fy)
    is_closed_boat = False
    extra_kw = {}
    if bid == 'b_boat':
        extra_kw['tips'] = ['游船需另购票：参考35元/人/次（包船半小时600元可坐8人），以现场公示为准', '大船限乘10人、小船限乘8人（含婴幼儿）', '游船环绕秘境一圈中途不停靠，船票售出后不改不退']
        extra_kw['narrationAudio'] = 'assets/jimeng/narration/birds_boat.mp3'
        extra_kw['narrationText'] = narration_map['birds_boat']
    if bid == 'b_gate':
        extra_kw['narrationAudio'] = 'assets/jimeng/narration/birds_intro.mp3'
        extra_kw['narrationText'] = narration_map['birds_intro']
        extra_kw['tags'] = ['飞鸟乐园', '正门', '会江站接驳', '跨园区交通']
    else:
        extra_kw['tags'] = ['飞鸟乐园', bname.split('（')[0]]
    p = add_poi(bid, bname, bcat, 'birds', '飞鸟乐园', blat, blon, mode='snap',
                openHours=oh, description=desc, **extra_kw)
    if ref_t in detail_text_map.get(('birds', ref_t), (None, None))[1] if False else False:
        pass
    urls = detail_img_map.get(('birds', ref_t.strip()), [])
    if urls:
        local_p = []
        for i, u in enumerate(urls[:2]):
            key = f'{bid}_{i+1}'
            download_tasks.append((u, key))
            local_p.append(key)
        p['photos'] = [{'src': x, 'kind': '官网实拍'} for x in local_p]
        p['photoKind'] = '官网实拍'
    else:
        p['photos'] = [{'src': 'assets/jimeng/img/zone_safari.jpg', 'kind': 'AI主题插画'}]
        p['photoKind'] = 'AI主题插画'
    if custom_url:
        p['url'] = custom_url
    elif ref_t:
        u = official_detail_url('birds', ref_t)
        if u: p['url'] = u
    # 3D model hint for Birds Park
    bmodels = {
        'b_gate': {'type': 'gate', 'w': 20, 'h': 10, 'color': 0x0ea5e9},
        'b_boat': {'type': 'boat_dock'},
        'b_flying_show': {'type': 'amphitheatre'},
        'b_elf_house': {'type': 'theatre', 'color': 0x0d9488},
        'b_kids_land': {'type': 'kiddie_ride', 'color': 0xf59e0b},
        'b_flamingo_island': {'type': 'flamingo_pond'},
        'b_hippo': {'type': 'hippo_pool'},
        'b_crocodile': {'type': 'hippo_pool'},
    }
    p['model'] = bmodels.get(bid, {'type': 'bird_canopy'})

# ================= HOTELS & TRANSPORT & SERVICES =================
hotel_data = [
    ('h_chimelong', '长隆酒店（白虎餐厅）', 23.004072, 113.322259, 'chimelong_hotel',
     '长隆度假区核心位置的旗舰生态度假酒店，环抱亚热带园林。招牌“白虎自助餐厅”可以一边享用自助餐一边近距离观赏白虎，还有火烈鸟岛、超大泳池与亲子探趣房型。住客可享一票多园等专属权益（以套餐为准）。',
     '入住时间：15:00；退房时间：次日11:00。住客行李贮存免费、停车免费（需提前在前台或礼宾部办理授权）。'),
    ('h_panda', '长隆熊猫酒店', 23.008529, 113.326349, 'panda_hotel',
     '以大熊猫三胞胎“萌帅酷”为主题打造的梦幻城堡酒店！拥有萌萌房（粉红可爱）、帅帅房（奔放红调）、酷酷房（活力橙调）与王子家庭房四大主题房型。熊猫自助餐厅萌趣十足，地理位置优越，步行可达欢乐世界北门与长隆国际大马戏。',
     '入住时间：15:00；退房时间：次日11:00。住客寄存与停车免费（停车需办理授权）。住客可享提前入园或专属通道等酒店权益（以当期政策为准）。'),
    ('h_xiangjiang', '长隆香江酒店', 23.012052, 113.305343, 'hotel_generic',
     '位于野生动物世界北门西北侧（近香江大道/105国道），以岭南风情与动物主题结合为特色，性价比突出，适合第二天一早冲野生动物世界北门的家庭。周边餐饮与生活配套丰富。',
     '入住时间：15:00；退房时间：次日11:00。住客行李寄存免费（需礼宾部授权）、停车免费。'),
]
for hid, hname, lat, lon, mtype, desc, stay in hotel_data:
    add_poi(hid, hname, 'hotel', 'hotel', '度假酒店', lat, lon, mode='exact',
            openHours='全年营业（入住15:00 / 退房11:00）', description=desc,
            tips=[stay, '可通过长隆旅游APP/微信小程序预订“酒店+乐园”套票，性价比更高', '生日当天注册会员并在指定餐厅消费可享自助餐净价5折（以会员规则为准）'],
            photos=[], photo_kind='官网实拍', tags=['酒店', '住宿', '套票'], model={'type': mtype})
    poi_index[hid]['narrationAudio'] = 'assets/jimeng/narration/hotels_intro.mp3'
    poi_index[hid]['narrationText'] = narration_map['hotels_intro']
    poi_index[hid]['url'] = 'https://www.chimelong.com/gz/' + ('chimelonghotel/' if hid=='h_chimelong' else 'pandahotel/' if hid=='h_panda' else 'xjHotel/')

# Metro & transit
add_poi('t_metro_e', '汉溪长隆地铁站 E出口（推荐）', 'transport', 'transit', '地铁广场', 22.996981, 113.324164, mode='exact',
        openHours='地铁运营约06:04–00:03（以广州地铁官方为准）',
        description='广州地铁3号线与7号线交汇的“汉溪长隆站”E出口。出站即到长隆地铁广场，步行约5分钟到欢乐世界南门，广场旁设有免费穿梭巴士站可前往野生动物世界、大马戏和各酒店。也是广州南站方向（7号线直达，约15–20分钟）抵达长隆的首选出口。',
        photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
        narrationAudio='assets/jimeng/narration/metro_plaza.mp3', narration_text=narration_map['metro_plaza'],
        tags=['地铁', '3号线', '7号线', '交通', '入口'], model={'type': 'metro_entrance'})

add_poi('t_metro_d', '汉溪长隆地铁站 D出口', 'transport', 'transit', '地铁广场', 22.997507, 113.325087, mode='exact',
        openHours='地铁运营约06:04–00:03',
        description='汉溪长隆站D出口，与E出口一样直达长隆地铁广场。步行前往欢乐世界南门非常方便，周边有时代芳华里、K11 Select等商业配套可解决用餐。',
        photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
        tags=['地铁', 'D出口', '交通'], model={'type': 'metro_entrance'})

add_poi('t_intercity_e', '城际广州长隆站（E出入口）', 'transport', 'transit', '城际车站', 22.994633, 113.321845, mode='exact',
        openHours='以广东城际当日列车时刻表为准',
        description='广东城际线“广州长隆站”（位于汉溪长隆站南侧）。官方推荐路线：从E出口离站后，步行至地铁汉溪长隆站A入口方向，通过地铁D/E出口或免费接驳巴士前往各园区与酒店。',
        photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
        tags=['城际', '轻轨', '交通'], model={'type': 'rail_station'})

add_poi('t_shuttle_hub', '度假区免费穿梭巴士站', 'transport', 'transit', '地铁广场', 22.997282, 113.323706, mode='exact',
        openHours='随各园区开园至闭园后时段运行（高峰约15–20分钟一班，以现场为准）',
        description='长隆免费穿梭巴士枢纽！在这里可免费乘车往返长隆野生动物世界、欢乐世界、水上乐园、大马戏以及长隆酒店、熊猫酒店等（往返香江酒店、飞鸟乐园的接驳线路以现场线路牌为准）。游玩两个以上园区或住客换园首选，省脚力！',
        photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
        tags=['穿梭巴士', '免费', '接驳', '交通'], model={'type': 'bus_stop_shelter'})

# Service POIs: luggage, visitor center, first aid, parking lots
parking_near = sorted([pl for pl in map_data['parking'] if len(pl['p'])>=3], key=lambda pl: -len(pl['p']))[:6]
for i, pl in enumerate(parking_near):
    cx = sum(p[0] for p in pl['p'])/len(pl['p'])
    cz = sum(p[1] for p in pl['p'])/len(pl['p'])
    lat, lon = to_ll(cx, cz)
    add_poi(f'svc_parking_{i+1}', f'停车场 P{i+1}' + (f'（{pl["n"]}）' if pl.get('n') else ''), 'service', 'transit', '停车场', lat, lon, mode='approx',
            openHours='随园区开放（住宿客人在酒店礼宾部授权可免费停车）',
            description=f'度假区停车设施（地图真实停车场轮廓位置之一，编号P{i+1}为导览示意编号）。节假日期间周边可能实行交通管控与分流，强烈建议提前通过导航软件查看实时空位，或优先乘坐地铁/穿梭巴士。',
            photos=['assets/jimeng/img/hero_cover.jpg'], photo_kind='AI主题插画',
            tags=['停车', '自驾', '停车场'], approx=True, model={'type': None})

add_poi('svc_paradise_center', '欢乐世界游客中心/行李寄存', 'service', 'paradise', '南门片区', 22.99925, 113.32345, mode='snap',
        openHours='随园区营业时间开放',
        description='提供行李寄存（有偿，尺寸超过56cm×36cm×23cm的行李箱建议寄存）、失物招领、婴儿车/轮椅使用服务咨询、医疗与母婴服务指引等。',
        photos=['assets/jimeng/img/zone_paradise.jpg'], photo_kind='AI主题插画',
        tags=['寄存', '游客中心', '服务'], model={'type': 'service_kiosk'})

add_poi('svc_safari_locker', '动物世界北门寄存柜', 'service', 'safari', '北门区外广场', 23.00935, 113.3104, mode='snap',
        openHours='随园区营业时间开放',
        description='北门外广场自助寄存柜：小柜（背包）参考10元/前（含）2小时、超出后5元/小时、每天封顶25元；中柜（18寸以内）等规格以现场收费牌为准。南门广场外同样设有寄存柜。',
        photos=['assets/photos/s_gate_north_1.jpg'], photo_kind='官网实拍',
        tags=['寄存', '北门', '服务'], model={'type': 'service_kiosk'})

# Extra dining in Safari with official detail URLs not needed
# Attach hotel real photos from hotel official pages
def find_hotel_imgs(fn, patterns):
    s = open(fn, encoding='utf-8').read()
    urls = []
    for u in re.findall(r'https://cdn\.chimelong\.com/(?:assets/images|upload)/[^"\'\s)]+\.(?:jpg|png)', s):
        if any(p in u for p in patterns) and u not in urls:
            urls.append(u)
    return urls

h_imgs_map = {
    'h_chimelong': find_hotel_imgs('official_chimelonghotel.html', ['bh.', 'pic1', 'item1'])[:2],
    'h_panda': find_hotel_imgs('official_pandahotel.html', ['pic1_pc', 'pic2_pc', 'pic1.'])[:2],
    'h_xiangjiang': find_hotel_imgs('official_xjHotel.html', ['pic', 'item1', 'banner'])[:2],
}
for hid, urls in h_imgs_map.items():
    lp = []
    for i, u in enumerate(urls[:2]):
        k = f'{hid}_{i+1}'
        download_tasks.append((u, k))
        lp.append({'src': k, 'kind': '官网实拍'})
    if lp:
        poi_index[hid]['photos'] = lp
        poi_index[hid]['photoKind'] = '官网实拍'

# Add safari landmark real photos for s_train_station / cable / flamingo if from pool
if not poi_index['s_train_station']['photos']:
    u = detail_img_map.get(('safari', '空中缆车'))
# For s_train_station, use safari banner image (pic-1-mb or group-16)
saf_home_imgs = re.findall(r'https://cdn\.chimelong\.com/assets/images/(?:pic-1|group-16|item1)[^"\']*\.jpg', open('official_safaripark.html').read())
if saf_home_imgs:
    k = 's_train_station_1'
    download_tasks.append((saf_home_imgs[0], k))
    poi_index['s_train_station']['photos'] = [{'src': k, 'kind': '官网实拍'}]
if poi_index['s_cable_swan_st']['photos']:
    poi_index['s_cable_swan_st']['photos'] = [{'src': 's_cable_loop_1', 'kind': '官网实拍'}]
    poi_index['s_cable_savanna_st']['photos'] = [{'src': 's_cable_loop_1', 'kind': '官网实拍'}]
    poi_index['s_cable_swan_st']['photos'] = [{'src': 's_cable_loop_1', 'kind': '官网实拍'}]

# Resolve 's_cable_loop_1' etc. task-based refs
# Run downloads
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
unique_dl = {}
for u, key in download_tasks:
    if not u: continue
    unique_dl.setdefault(key, u)

# Add a few official map images resize
official_maps = {
    'resort_map.jpg': ('maps/resort.png', 2400, 82),
    'paradise_map.jpg': ('maps/paradise.png', 2400, 84),
    'safari_map.jpg': ('maps/safari.png', 1800, 84),
    'waterpark_map.jpg': ('maps/waterpark.jpg', 1800, 82),
    'birdspark_map.jpg': ('maps/birdspark.jpg', 1400, 84),
}
for out_name, (src, mw, q) in official_maps.items():
    dst = os.path.join(OUT_MAPS, out_name)
    subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', str(q), '-Z', str(mw), src, '--out', dst], capture_output=True)
    subprocess.run(['chmod', '644', dst])

def download_one(kv):
    key, url = kv
    tmp = os.path.join(OUT_PHOTOS, f'_tmp_{key}')
    # Determine ext
    ext = '.png' if url.lower().endswith('.png') else '.jpg'
    tmp_full = tmp + ext
    try:
        req = urllib.request.Request(url, headers={'User-Agent': UA, 'Referer': 'https://www.chimelong.com/'})
        with urllib.request.urlopen(req, timeout=30) as r:
            data = r.read()
        open(tmp_full, 'wb').write(data)
        # check alpha
        pr = subprocess.run(['sips', '-g', 'hasAlpha', tmp_full], capture_output=True, text=True)
        has_alpha = 'hasAlpha: yes' in pr.stdout
        # Some PNGs are opaque photos: check corner? Keep jpg if extension in source was .jpg or alpha no
        if has_alpha and url.lower().endswith('.png'):
            # keep png if likely cutout, but ride photos as png are big; test size
            pass
        # Resize to max 960
        out_jpg = os.path.join(OUT_PHOTOS, key + '.jpg')
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '76', '-Z', '960', tmp_full, '--out', out_jpg], capture_output=True)
        # verify output is valid & non-black by file size (alpha cutouts turned black bg -> fallback to png)
        sz = os.path.getsize(out_jpg) if os.path.exists(out_jpg) else 0
        if sz < 15000 and has_alpha:
            out_png = os.path.join(OUT_PHOTOS, key + '.png')
            subprocess.run(['sips', '-s', 'format', 'png', '-Z', '960', tmp_full, '--out', out_png], capture_output=True)
            for p in (tmp_full, out_jpg):
                if os.path.exists(p): os.remove(p)
            return key, 'jpg_missing_png', os.path.getsize(out_png)
        # Also verify jpeg isn't tiny/black when alpha existed: if sz < 25000 and has_alpha and url.lower().endswith('.png'):
        if has_alpha and url.lower().endswith('.png') and sz < 60000:
            # composite check: convert with white bg via sips isn't built-in; keep PNG for crisp transparent graphics
            out_png = os.path.join(OUT_PHOTOS, key + '.png')
            subprocess.run(['sips', '-s', 'format', 'png', '-Z', '960', tmp_full, '--out', out_png], capture_output=True)
            os.remove(tmp_full); os.remove(out_jpg)
            return key, '.png', os.path.getsize(out_png)
        os.remove(tmp_full)
        return key, '.jpg', sz
    except Exception as e:
        for p in (tmp_full, tmp + '.jpg', tmp + '.png'):
            if os.path.exists(p): os.remove(p)
        return key, None, str(e)

results = {}
print('Downloading photos count:', len(unique_dl), flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
    for key, ext, info in ex.map(download_one, unique_dl.items()):
        results[key] = (ext, info)

ok_photo = sum(1 for ext, _ in results.values() if ext in ('.jpg', '.png'))
print('Photo download ok:', ok_photo, '/', len(unique_dl))

def photo_path(src):
    if src.startswith('assets/'):
        return src
    if src in results and results[src][0] in ('.jpg', '.png'):
        return f'assets/photos/{src}{results[src][0]}'
    return ''

for p in pois:
    resolved = []
    for ph in p['photos']:
        if isinstance(ph, dict):
            if 'task' in ph:
                pp = photo_path(ph['task'])
            else:
                src = ph['src']
                if src in results:
                    src = photo_path(src)
                elif not src.startswith('assets/') and not src.endswith('.jpg') and not src.endswith('.png'):
                    src = photo_path(src) or src
                pp = src
            if pp and os.path.exists(os.path.join(ROOT, 'public', pp)):
                item = {'src': pp, 'kind': ph.get('kind', p.get('photoKind', '官网实拍'))}
                if item not in resolved: resolved.append(item)
    # fallback by category/park if no photos
    if not resolved:
        if p['category'] in ('ride', 'gate', 'show') and p['park'] == 'paradise':
            resolved = [{'src': 'assets/jimeng/img/zone_paradise.jpg', 'kind': 'AI主题插画'}]
        elif p['category'] == 'animal' or p['park'] == 'safari':
            resolved = [{'src': 'assets/jimeng/img/zone_safari.jpg', 'kind': 'AI主题插画'}]
        else:
            resolved = [{'src': 'assets/jimeng/img/zone_circus.jpg' if p['park']=='circus' else 'assets/jimeng/img/hero_cover.jpg', 'kind': 'AI主题插画'}]
    p['photos'] = resolved
    if not p.get('narrationText'):
        p['narrationText'] = (f'{p["name"]}。' + p['description'])[:240]
    # clean tags defaults
    if 'tags' not in p:
        p['tags'] = [p['zone'], p['name'][:4]]

# Filter trees around POI model anchors (avoid trees growing inside buildings/rides)
exclude_circles = []
for p in pois:
    mt = (p.get('model') or {}).get('type')
    if not mt: continue
    r = 16
    if mt in ('circus_dome',): r = 62
    elif mt in ('chimelong_hotel',): r = 72
    elif mt in ('panda_hotel',): r = 60
    elif mt in ('hotel_generic',): r = 38
    elif mt in ('rocket_coaster', 'circus_coaster', 'launch_coaster'): r = 34
    elif mt in ('vertical_coaster_wip',): r = 45
    elif mt in ('carousel', 'ferris_wheel', 'pendulum', 'drop_tower', 'pirate_ship', 'swing_chair'): r = 15
    elif mt in ('gate', 'safari_gate'): r = 14
    elif mt in ('kiddie_ride',): r = 8
    exclude_circles.append((p['mx'], p['mz'], r))

clean_trees = []
for tr in map_data['trees']:
    tx, tz = tr[0], tr[1]
    ok = True
    for ex, ez, er in exclude_circles:
        if abs(tx - ex) < er and abs(tz - ez) < er and math.hypot(tx - ex, tz - ez) < er:
            ok = False; break
    if ok: clean_trees.append(tr)
map_data['trees'] = clean_trees
json.dump(map_data, open(os.path.join(OUT_DATA, 'mapData.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('Cleaned trees count:', len(clean_trees))

json.dump(pois, open(os.path.join(OUT_DATA, 'pois.json'), 'w'), ensure_ascii=False, indent=1)
print('Total POIs:', len(pois))
with_photo = sum(1 for p in pois if p['photos'] and p['photos'][0]['kind'] != 'AI主题插画')
print('POIs with real official photos:', with_photo)
with_audio = sum(1 for p in pois if p.get('narrationAudio'))
print('POIs with pre-generated jimeng voice narration:', with_audio)
