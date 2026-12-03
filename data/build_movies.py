"""Build movies.json for Netflix Discovery V4 from the JustWatch Netflix catalog (July 2022)."""
import ast, json, re, sys, collections
import pandas as pd

D = sys.argv[1]  # data dir
OUT = sys.argv[2]

GENRES = {
    'drama': 'Drama', 'comedy': 'Comedy', 'thriller': 'Thriller', 'romance': 'Romance',
    'action': 'Action', 'documentation': 'Documentary', 'crime': 'Crime', 'family': 'Family',
    'fantasy': 'Fantasy', 'animation': 'Animation', 'horror': 'Horror', 'scifi': 'Sci-Fi',
    'music': 'Music', 'history': 'History', 'sport': 'Sport', 'war': 'War', 'western': 'Western',
}
COUNTRIES = {
    'US': 'USA', 'IN': 'India', 'GB': 'UK', 'FR': 'France', 'CA': 'Canada', 'ES': 'Spain',
    'JP': 'Japan', 'DE': 'Germany', 'MX': 'Mexico', 'PH': 'Philippines', 'NG': 'Nigeria',
    'BR': 'Brazil', 'TR': 'Turkey', 'IT': 'Italy', 'CN': 'China', 'ID': 'Indonesia',
    'AR': 'Argentina', 'KR': 'South Korea', 'EG': 'Egypt', 'AU': 'Australia', 'BE': 'Belgium',
    'HK': 'Hong Kong', 'TH': 'Thailand', 'PL': 'Poland', 'ZA': 'South Africa', 'SE': 'Sweden',
    'DK': 'Denmark', 'NO': 'Norway', 'NL': 'Netherlands', 'IE': 'Ireland', 'NZ': 'New Zealand',
    'CO': 'Colombia', 'CL': 'Chile', 'TW': 'Taiwan', 'LB': 'Lebanon', 'AE': 'UAE', 'SA': 'Saudi Arabia',
    'IL': 'Israel', 'RU': 'Russia', 'CH': 'Switzerland', 'AT': 'Austria', 'PE': 'Peru',
    'MY': 'Malaysia', 'SG': 'Singapore', 'PK': 'Pakistan', 'KE': 'Kenya', 'GH': 'Ghana',
    'UY': 'Uruguay', 'CZ': 'Czechia', 'HU': 'Hungary', 'RO': 'Romania', 'IS': 'Iceland',
    'FI': 'Finland', 'PT': 'Portugal', 'GR': 'Greece', 'VN': 'Vietnam', 'JO': 'Jordan',
    'MA': 'Morocco', 'TN': 'Tunisia', 'IR': 'Iran', 'BD': 'Bangladesh', 'LU': 'Luxembourg',
}

def kw(*words):
    return re.compile(r'\b(' + '|'.join(words) + r')', re.I)

# Sub-genres: each is a real rule over the data. 'co' = also tagged with that genre;
# 'kw' = theme words in the plot description.
SUB = {
    'Action': [
        ('Superhero', {'kw': kw('superhero', 'super hero', 'superpower', 'super-power', 'vigilante')}),
        ('Spy & Espionage', {'kw': kw('spy', 'spies', 'espionage', 'cia\\b', 'mi6', 'secret agent', 'undercover')}),
        ('Martial Arts', {'kw': kw('martial art', 'kung fu', 'karate', 'samurai', 'ninja', 'swordsm', 'fighter\\b', 'mma\\b')}),
        ('Military', {'kw': kw('soldier', 'military', 'special forces', 'navy seal', 'commando', 'mercenar', 'army')}),
        ('Heist', {'kw': kw('heist', 'robbery', 'robbers?\\b', 'thie(f|ves)', 'steal', 'bank job')}),
        ('Action Sci-Fi', {'co': 'scifi'}),
    ],
    'Comedy': [
        ('Romantic Comedy', {'co': 'romance'}),
        ('Stand-Up', {'kw': kw('stand-up', 'standup', 'comedy special', 'comedian')}),
        ('Crime Comedy', {'co': 'crime'}),
        ('Family Comedy', {'co': 'family'}),
        ('Coming-of-Age', {'kw': kw('teen', 'high school', 'coming-of-age', 'coming of age', 'adolescen')}),
        ('Workplace', {'kw': kw('boss', 'office', 'coworker', 'co-worker', 'job\\b', 'employee')}),
    ],
    'Drama': [
        ('Family Drama', {'kw': kw('father', 'mother', 'daughter', 'son\\b', 'sons\\b', 'siblings?', 'brothers?', 'sisters?', 'family')}),
        ('Crime Drama', {'co': 'crime'}),
        ('Period Drama', {'co': 'history'}),
        ('Coming-of-Age', {'kw': kw('teen', 'high school', 'coming-of-age', 'coming of age', 'adolescen')}),
        ('True Story', {'kw': kw('true story', 'based on the (true|real)', 'real-life', 'real life', 'inspired by (the )?true')}),
        ('Legal & Political', {'kw': kw('lawyer', 'attorney', 'courtroom', 'trial\\b', 'politician', 'election', 'president')}),
    ],
    'Thriller': [
        ('Psychological', {'kw': kw('obsess', 'paranoi', 'psycholog', 'haunted by', 'sanity', 'delusion')}),
        ('Crime Thriller', {'co': 'crime'}),
        ('Mystery', {'kw': kw('mystery', 'mysterious', 'disappear', 'vanish', 'missing', 'whodunit')}),
        ('Conspiracy', {'kw': kw('conspira', 'cover-up', 'cover up', 'corrupt')}),
        ('Survival', {'kw': kw('surviv', 'trapped', 'stranded', 'hostage', 'kidnap')}),
    ],
    'Horror': [
        ('Supernatural', {'kw': kw('ghost', 'demon', 'spirit', 'possess', 'haunt', 'curse', 'exorcis', 'witch')}),
        ('Slasher', {'kw': kw('slasher', 'killer', 'masked', 'murderous', 'serial')}),
        ('Monster & Creature', {'kw': kw('monster', 'creature', 'zombie', 'vampire', 'werewolf', 'alien', 'beast')}),
        ('Psychological Horror', {'co': 'thriller'}),
        ('Horror Comedy', {'co': 'comedy'}),
    ],
    'Sci-Fi': [
        ('Space', {'kw': kw('space', 'planet', 'astronaut', 'galax', 'spaceship', 'mars\\b', 'moon\\b')}),
        ('Dystopian', {'kw': kw('dystop', 'apocalyp', 'post-apocalyp', 'future', 'futuristic', 'totalitarian')}),
        ('Time Travel', {'kw': kw('time travel', 'time-travel', 'time loop', 'back in time', 'timeline', 'past and')}),
        ('AI & Robots', {'kw': kw('robot', 'android', 'artificial intelligence', '\\bai\\b', 'cyborg', 'virtual')}),
        ('Aliens', {'kw': kw('alien', 'extraterrestrial', 'invasion', 'ufo')}),
    ],
    'Romance': [
        ('Romantic Comedy', {'co': 'comedy'}),
        ('Romantic Drama', {'co': 'drama'}),
        ('Teen Romance', {'kw': kw('teen', 'high school', 'student', 'prom\\b')}),
        ('Holiday Romance', {'kw': kw('christmas', 'holiday', 'valentine', 'wedding')}),
        ('Period Romance', {'co': 'history'}),
    ],
    'Documentary': [
        ('True Crime', {'co': 'crime'}),
        ('Music Docs', {'co': 'music'}),
        ('Sports Docs', {'co': 'sport'}),
        ('Nature & Science', {'kw': kw('nature', 'wildlife', 'animal', 'ocean', 'planet', 'climate', 'scien', 'environment')}),
        ('History & Politics', {'co': 'history'}),
        ('Food & Culture', {'kw': kw('food', 'chef', 'cook', 'cuisine', 'fashion', 'art\\b', 'artist')}),
    ],
    'Animation': [
        ('Family Animation', {'co': 'family'}),
        ('Anime', {'country': 'JP'}),
        ('Animated Comedy', {'co': 'comedy'}),
        ('Animated Fantasy', {'co': 'fantasy'}),
        ('Animated Action', {'co': 'action'}),
    ],
    'Crime': [
        ('Heist', {'kw': kw('heist', 'robbery', 'robbers?\\b', 'thie(f|ves)', 'steal', 'con artist', 'con man')}),
        ('Detective', {'kw': kw('detective', 'investigat', 'cop\\b', 'police', 'inspector')}),
        ('Gangster', {'kw': kw('gang', 'mob\\b', 'mafia', 'cartel', 'drug lord', 'crime boss', 'mobster')}),
        ('Serial Killer', {'kw': kw('serial killer', 'murders', 'killer')}),
        ('True Crime', {'co': 'documentation'}),
    ],
    'Family': [
        ('Animated', {'co': 'animation'}),
        ('Family Comedy', {'co': 'comedy'}),
        ('Family Fantasy', {'co': 'fantasy'}),
        ('Holiday', {'kw': kw('christmas', 'holiday', 'santa', 'halloween')}),
        ('Animal Tales', {'kw': kw('dog', 'cat\\b', 'animal', 'horse', 'pet\\b', 'puppy')}),
    ],
    'Fantasy': [
        ('Magic & Witches', {'kw': kw('magic', 'witch', 'wizard', 'sorcer', 'spell')}),
        ('Fairy Tale', {'kw': kw('princess', 'prince\\b', 'kingdom', 'fairy', 'dragon')}),
        ('Supernatural', {'kw': kw('ghost', 'spirit', 'supernatural', 'demon', 'angel')}),
        ('Animated Fantasy', {'co': 'animation'}),
        ('Fantasy Romance', {'co': 'romance'}),
    ],
    'Music': [
        ('Concert & Docs', {'co': 'documentation'}),
        ('Musical Romance', {'co': 'romance'}),
        ('Musical Comedy', {'co': 'comedy'}),
        ('Rise to Fame', {'kw': kw('singer', 'band\\b', 'rapper', 'star\\b', 'stardom', 'career')}),
    ],
    'History': [
        ('War History', {'co': 'war'}),
        ('Biopic', {'kw': kw('true story', 'life of', 'biopic', 'real-life', 'legendary', 'inspired by')}),
        ('Historical Docs', {'co': 'documentation'}),
        ('Period Drama', {'co': 'drama'}),
    ],
    'Sport': [
        ('Football & Soccer', {'kw': kw('football', 'soccer', 'quarterback', 'nfl')}),
        ('Boxing & Combat', {'kw': kw('boxer', 'boxing', 'fighter', 'wrestl', 'mma\\b', 'ufc')}),
        ('Sports Docs', {'co': 'documentation'}),
        ('Underdog', {'kw': kw('underdog', 'team\\b', 'coach', 'championship', 'against all odds')}),
    ],
    'War': [
        ('World War II', {'kw': kw('world war ii', 'wwii', 'nazi', 'hitler', '194[0-5]', 'world war 2', 'holocaust')}),
        ('Modern Conflict', {'kw': kw('iraq', 'afghan', 'syria', 'terror', 'insurgen')}),
        ('War Docs', {'co': 'documentation'}),
        ('War Drama', {'co': 'drama'}),
    ],
    'Western': [
        ('Classic Western', {'year_lt': 1990}),
        ('Modern Western', {'year_gte': 1990}),
        ('Western Action', {'co': 'action'}),
    ],
}

t = pd.read_csv(f'{D}/nf_titles.csv')
m = t[t.type == 'MOVIE'].copy()
cr = pd.read_csv(f'{D}/nf_credits.csv')
directors = cr[cr.role == 'DIRECTOR'].groupby('id')['name'].apply(list).to_dict()
cast = cr[cr.role == 'ACTOR'].groupby('id')['name'].apply(lambda s: list(s)[:4]).to_dict()

def reach(v):
    if pd.isna(v): return 'Unrated'
    if v >= 100_000: return 'Blockbuster'
    if v >= 10_000: return 'Well known'
    if v >= 1_000: return 'Niche'
    return 'Deep cut'

def num(x, nd=1):
    return None if pd.isna(x) else round(float(x), nd)

out, sub_counts = [], collections.Counter()
for _, r in m.iterrows():
    gk = [g for g in ast.literal_eval(r.genres) if g in GENRES]
    ck = ast.literal_eval(r.production_countries)
    desc = '' if pd.isna(r.description) else str(r.description).replace('\ufffd', '').strip()
    year = int(r.release_year)
    subs = []
    for gkey in gk:
        gname = GENRES[gkey]
        for sname, rule in SUB.get(gname, []):
            ok = (('co' in rule and rule['co'] in gk) or
                  ('kw' in rule and rule['kw'].search(desc)) or
                  ('country' in rule and rule['country'] in ck) or
                  ('year_lt' in rule and year < rule['year_lt']) or
                  ('year_gte' in rule and year >= rule['year_gte']))
            if ok:
                subs.append(f'{gname}/{sname}')
                sub_counts[f'{gname}/{sname}'] += 1
    out.append({
        'id': r.id, 't': str(r.title), 'y': year, 'd': desc,
        'r': None if pd.isna(r.age_certification) else r.age_certification,
        'rt': int(r.runtime) if not pd.isna(r.runtime) else None,
        'g': [GENRES[g] for g in gk],
        'c': [COUNTRIES.get(c, c) for c in ck],
        's': num(r.imdb_score), 'v': None if pd.isna(r.imdb_votes) else int(r.imdb_votes),
        'p': num(r.tmdb_popularity), 'i': None if pd.isna(r.imdb_id) else r.imdb_id,
        'dir': directors.get(r.id, [])[:3], 'cast': cast.get(r.id, []),
        'sub': subs, 'reach': reach(r.imdb_votes),
    })

for g, rules in SUB.items():
    print(g, [(s, sub_counts[f'{g}/{s}']) for s, _ in rules])
print(len(out), 'movies')
with open(OUT, 'w') as f:
    f.write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False, separators=(',', ':')) for o in out) + '\n]\n')
