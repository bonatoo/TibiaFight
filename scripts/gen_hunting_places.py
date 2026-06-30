from pathlib import Path

"""
Legacy helper: builds _hunting_block.sql for inspection only.

Canonical hunting seed (DELETE + loot_gold columns + classic spots + rare_loot)
lives in supabase/schema.sql. Do NOT wire SCHEMA.write_text back without extending
PLACES to every hunting_places row and matching rare_loot deletes.
"""


def sql_str(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def voc(v):
    return "null" if v is None else sql_str(v)


# Mirrors core places from schema.sql (subset). Each row: ..., sort_order, loot_gold_min, loot_gold_max
PLACES = [
    ("rotworm_caves", "Rotworm Caves (Carlin)",
     "Twisting tunnels packed with rotworms and the odd cave rat. The classic low-level grind — slow but profitable.",
     8, 30, None, 15000, 1, "bg-amber-950/40", 10, 0, 80),
    ("amazon_tower_carlin", "Amazon Tower (Carlin)",
     "Wooden platforms and rope bridges above the plains. Huntresses rain spears from above — watch your step.",
     12, 35, "knight,paladin", 17500, 2, "bg-rose-900/35", 12, 0, 120),
    ("ghostlands_carlin", "GhostLand (Carlin)",
     "Foggy moors north of Carlin where vermin crawl between tombstones — shallow graves yield modest coin; deeper fog hides richer salvage.",
     8, 20, "sorcerer,druid", 11000, 1, "bg-slate-900/50", 14, 0, 300),
    ("femor_hills_carlin", "Femor Hills (Carlin)",
     "Rolling green hills patrolled by outlaws and beasts. Open ground favours distance weapons and quick feet.",
     15, 35, None, 19500, 2, "bg-emerald-950/30", 16, 0, 100),
    ("ancient_temple_thais", "Ancient Temple – Easy (Thais)",
     "Upper sandstone halls: trolls, orcs and walking dead — starter chaos before the temple depths.",
     8, 15, None, 14000, 1, "bg-amber-900/35", 38, 0, 800),
    ("ancient_temple_thais_medium", "Ancient Temple – Medium (Thais)",
     "Mid halls infested with fire devils, eye tyrants, cyclopes and horned bull-men.",
     15, 30, None, 26000, 3, "bg-amber-800/35", 39, 0, 120),
    ("ancient_temple_thais_hard", "Ancient Temple – Dragon Halls (Thais)",
     "Deepest halls where adult dragons guard molten chambers — level 35+ only.",
     35, 90, "knight,paladin,sorcerer,druid", 72000, 5, "bg-orange-950/45", 40, 0, 45),
    ("cyclops_sternum_thais", "Cyclops Camp (Mount Sternum)",
     "Rocky slopes east of Thais where one-eyed raiders tend their bonfires. Steel and timing beat brute strength.",
     20, 45, "knight,paladin", 29000, 3, "bg-stone-800/40", 41, 0, 100),
    ("orc_fortress", "Orc Fortress (Venore)",
     "Stone corridors beneath Venore swamp — seasoned greenskins stack loot from wars long past.",
     40, 90, None, 40000, 4, "bg-emerald-950/40", 69, 0, 120),
    ("troll_caves_thais", "Troll Cave (Thais)",
     "Slime-slick tunnels where clubs rule — mostly trolls guarding scraps.",
     10, 28, "knight,paladin", 16500, 1, "bg-lime-950/25", 42, 0, 10),
    ("small_dragon_thais", "Small Dragon Lair (Thais)",
     "Volcanic pocket north of Thais — young dragons without lesser filler spawns.",
     40, 70, "paladin,sorcerer,druid", 52000, 4, "bg-orange-950/40", 43, 0, 45),
]

LINKS = [
    ("rotworm_caves", "rotworm", 7),
    ("rotworm_caves", "cave_rat", 3),
    ("rotworm_caves", "rat", 2),
    ("amazon_tower_carlin", "amazon", 6),
    ("amazon_tower_carlin", "valkyrie", 3),
    ("ghostlands_carlin", "rat", 4),
    ("ghostlands_carlin", "cave_rat", 3),
    ("ghostlands_carlin", "spider", 2),
    ("ghostlands_carlin", "snake", 2),
    ("femor_hills_carlin", "amazon", 5),
    ("femor_hills_carlin", "valkyrie", 3),
    ("femor_hills_carlin", "spider", 2),
    ("femor_hills_carlin", "orc", 2),
    ("ancient_temple_thais", "troll", 3),
    ("ancient_temple_thais", "orc", 3),
    ("ancient_temple_thais", "skeleton", 3),
    ("ancient_temple_thais", "rotworm", 3),
    ("ancient_temple_thais", "poison_spider", 3),
    ("ancient_temple_thais", "ghoul", 3),
    ("ancient_temple_thais_medium", "fire_devil", 3),
    ("ancient_temple_thais_medium", "beholder", 3),
    ("ancient_temple_thais_medium", "cyclops", 4),
    ("ancient_temple_thais_medium", "cyclops_smith", 2),
    ("ancient_temple_thais_medium", "minotaur", 3),
    ("ancient_temple_thais_medium", "minotaur_archer", 3),
    ("ancient_temple_thais_medium", "minotaur_guard", 2),
    ("ancient_temple_thais_medium", "minotaur_mage", 2),
    ("ancient_temple_thais_hard", "dragon", 5),
    ("ancient_temple_thais_hard", "dragon_lord", 2),
    ("cyclops_sternum_thais", "cyclops", 6),
    ("cyclops_sternum_thais", "cyclops_smith", 2),
    ("orc_fortress", "orc_warrior", 4),
    ("orc_fortress", "orc_berserker", 4),
    ("orc_fortress", "orc_leader", 2),
    ("orc_fortress", "orc", 3),
    ("orc_fortress", "orc_spearman", 3),
    ("orc_fortress", "orc_shaman", 2),
    ("troll_caves_thais", "troll", 10),
    ("small_dragon_thais", "dragon", 6),
    ("small_dragon_thais", "dragon_lord", 3),
]


def main():
    lines = []
    lines.append(
        "delete from public.hunting_places where id in "
        "('bear_caves_carlin', 'thais_cyclops_sternum', 'thais_orc_fortress_near');"
    )
    lines.append("")
    lines.append(
        "insert into public.hunting_places (id, name, description, recommended_min_level, "
        "recommended_max_level, recommended_vocations, base_exp_per_hour, danger_level, "
        "background_class, sort_order, loot_gold_min, loot_gold_max) values"
    )
    rows = []
    for tup in PLACES:
        pid, name, desc, lo, hi, rv, bxp, dng, bg, so, gmin, gmax = tup
        gmin_sql = "null" if gmin is None else str(gmin)
        gmax_sql = "null" if gmax is None else str(gmax)
        rows.append(
            f"  ({sql_str(pid)}, {sql_str(name)},\n    {sql_str(desc)},\n"
            f"    {lo}, {hi}, {voc(rv)}, {bxp}, {dng}, {sql_str(bg)}, {so}, {gmin_sql}, {gmax_sql})"
        )
    lines.append(",\n".join(rows))
    lines.append("on conflict (id) do update set")
    lines.append("  name = excluded.name,")
    lines.append("  description = excluded.description,")
    lines.append("  recommended_min_level = excluded.recommended_min_level,")
    lines.append("  recommended_max_level = excluded.recommended_max_level,")
    lines.append("  recommended_vocations = excluded.recommended_vocations,")
    lines.append("  base_exp_per_hour = excluded.base_exp_per_hour,")
    lines.append("  danger_level = excluded.danger_level,")
    lines.append("  background_class = excluded.background_class,")
    lines.append("  sort_order = excluded.sort_order,")
    lines.append("  loot_gold_min = excluded.loot_gold_min,")
    lines.append("  loot_gold_max = excluded.loot_gold_max;")
    lines.append("")
    lines.append("------------------------------------------------------------")
    lines.append("-- Wire monsters into hunting places (with spawn weights).")
    lines.append("------------------------------------------------------------")
    lines.append("insert into public.hunting_place_monsters (place_id, monster_id, weight) values")
    lrows = [f"  ({sql_str(a)}, {sql_str(b)}, {w})" for a, b, w in LINKS]
    lines.append(",\n".join(lrows))
    lines.append("on conflict (place_id, monster_id) do update set weight = excluded.weight;")
    block = "\n".join(lines)
    Path(__file__).resolve().parent.parent.joinpath("_hunting_block.sql").write_text(block, encoding="utf-8")
    print("OK: wrote _hunting_block.sql (subset only — full seed is supabase/schema.sql)")


if __name__ == "__main__":
    main()
