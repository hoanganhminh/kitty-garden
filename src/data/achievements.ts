export interface AchievementDef {
  id: string;
  title: string;
  titleVi: string;
  desc: string;
  descVi: string;
  rewardCoins: number;
  iconFrame: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_pet', title: 'Warm Purrs', titleVi: 'Tiếng Gừ Ấm Áp', desc: 'Pet a cat in the Cozy Garden.', descVi: 'Vuốt ve một bé mèo trong vườn.', rewardCoins: 20, iconFrame: 2 },
  { id: 'pet_lover', title: 'Chief Headpatter', titleVi: 'Trùm Nựng Mèo', desc: 'Pet cats 15 times total.', descVi: 'Vuốt ve mèo đủ 15 lần.', rewardCoins: 55, iconFrame: 2 },
  { id: 'first_fish', title: 'Gone Fishin’', titleVi: 'Cần Thủ Tập Sự', desc: 'Catch your very first fish.', descVi: 'Câu được chú cá đầu tiên.', rewardCoins: 25, iconFrame: 1 },
  { id: 'angler_10', title: 'Sunset Angler', titleVi: 'Ngư Dân Hoàng Hôn', desc: 'Catch 10 fish total.', descVi: 'Câu tổng cộng 10 chú cá.', rewardCoins: 80, iconFrame: 4 },
  { id: 'fishdex_5', title: 'Pond Scholar', titleVi: 'Học Giả Ao Cá', desc: 'Discover 5 unique fish species.', descVi: 'Mở khóa 5 loài cá khác nhau.', rewardCoins: 90, iconFrame: 7 },
  { id: 'legend_catch', title: 'Golden Glint', titleVi: 'Ánh Kim Lấp Lánh', desc: 'Catch the legendary Golden Sardine!', descVi: 'Câu được Cá Mòi Hoàng Kim huyền thoại!', rewardCoins: 200, iconFrame: 6 },
  { id: 'fashion_cat', title: 'Dapper Fuzzball', titleVi: 'Mèo Có Gu', desc: 'Buy any new hat, weapon, or aura.', descVi: 'Mua một món mũ, vũ khí hoặc hiệu ứng mới.', rewardCoins: 40, iconFrame: 5 },
  { id: 'full_squad', title: 'Catnip Fellowship', titleVi: 'Biệt Đội Cỏ Mèo', desc: 'Recruit 3 cats into your garden.', descVi: 'Chiêu mộ 3 bé mèo vào vườn.', rewardCoins: 100, iconFrame: 2 },
  { id: 'first_win', title: 'Gate Crasher', titleVi: 'Phá Cổng Thành', desc: 'Clear your first Castle Road stage.', descVi: 'Vượt qua màn chiến đấu đầu tiên.', rewardCoins: 50, iconFrame: 3 },
  { id: 'baron_slayer', title: 'Feather Dusted!', titleVi: 'Phủi Lông Nam Tước', desc: 'Defeat Boss Baron Crow at Belltower Perch.', descVi: 'Đánh bại Boss Nam Tước Quạ.', rewardCoins: 180, iconFrame: 6 },
  { id: 'well_fed', title: 'Happy Belly', titleVi: 'No Căng Bụng', desc: 'Feed fish to level up a cat.', descVi: 'Cho mèo ăn cá để tăng cấp.', rewardCoins: 35, iconFrame: 1 },
  { id: 'grass_hopper', title: 'Grass Rustler', titleVi: 'Quậy Bụi Cỏ', desc: 'Wade through tall grass 40 times.', descVi: 'Chạy xuyên qua cỏ cao 40 lần.', rewardCoins: 30, iconFrame: 9 },
  { id: 'cozy_decorator', title: 'Garden Architect', titleVi: 'Kiến Trúc Sư Vườn', desc: 'Own 3 cozy garden decorations.', descVi: 'Sở hữu 3 món trang trí khu vườn.', rewardCoins: 65, iconFrame: 9 },
  { id: 'grass_hunter', title: 'Clover Seeker', titleVi: 'Thợ Săn Cỏ May Mắn', desc: 'Find 5 hidden treasures in tall grass.', descVi: 'Tìm 5 kho báu ẩn trong cỏ cao.', rewardCoins: 50, iconFrame: 0 },
  { id: 'firefly_ace', title: 'Lantern Dancer', titleVi: 'Vũ Công Đom Đóm', desc: 'Score 18+ in Dusk Firefly Catcher.', descVi: 'Đạt 18+ điểm bắt đom đóm.', rewardCoins: 90, iconFrame: 6 },
  { id: 'decor_cozy', title: 'Cozy Corner', titleVi: 'Góc Vườn Xinh', desc: 'Buy & place your first garden decoration.', descVi: 'Mua và đặt món trang trí vườn đầu tiên.', rewardCoins: 40, iconFrame: 9 },
  { id: 'grass_explorer', title: 'Meadow Sleuth', titleVi: 'Thám Tử Bụi Cỏ', desc: 'Discover 3 hidden secrets in tall grass.', descVi: 'Khám phá 3 bí mật ẩn trong cỏ cao.', rewardCoins: 60, iconFrame: 2 },
  { id: 'master_angler', title: 'Master Angler', titleVi: 'Bậc Thầy Câu Cá', desc: 'Discover 14 unique fish species.', descVi: 'Khám phá 14 loài cá khác nhau.', rewardCoins: 160, iconFrame: 7 },
  { id: 'shiny_hunter', title: 'Glitter Catch', titleVi: 'Thợ Săn Ánh Kim', desc: 'Catch a sparkling Golden Shiny fish.', descVi: 'Câu được một bé cá Ánh Kim lấp lánh.', rewardCoins: 140, iconFrame: 6 },
  { id: 'treasure_diver', title: 'Treasure Diver', titleVi: 'Thợ Vớt Kho Báu', desc: 'Reel up a sunken treasure chest.', descVi: 'Kéo lên một chiếc rương kho báu chìm.', rewardCoins: 110, iconFrame: 0 },
  { id: 'slime_buster', title: 'Slime Buster', titleVi: 'Diệt Vua Slime', desc: 'Defeat King Mudslime in Ch.2-3.', descVi: 'Đánh bại Vua Slime Bùn ở màn 2-3.', rewardCoins: 190, iconFrame: 3 },
  { id: 'crown_reclaimed', title: 'Crown Reclaimed!', titleVi: 'Chủ Nhân Vương Miện!', desc: 'Defeat Emperor Seagull & reclaim the Sardine Crown!', descVi: 'Hạ Hoàng Đế Hải Âu, đoạt lại Vương Miện Cá Mòi!', rewardCoins: 500, iconFrame: 6 },
  { id: 'endless_survivor', title: 'Endless Whiskers', titleVi: 'Chiến Binh Bền Bỉ', desc: 'Reach Wave 6 in Endless Survival.', descVi: 'Đạt Đợt 6 trong chế độ Sinh Tồn Vô Tận.', rewardCoins: 180, iconFrame: 6 },
  { id: 'master_chef', title: 'Master Cat Chef', titleVi: 'Vua Bếp Mèo Cam', desc: 'Cook a PERFECT bento at Grandpa’s Fish Grill.', descVi: 'Nướng hộp bento HOÀN HẢO tại bếp Ông Nội.', rewardCoins: 95, iconFrame: 1 },
  { id: 'wardrobe_royalty', title: 'Wardrobe Royalty', titleVi: 'Tín Đồ Thời Trang', desc: 'Own 8+ hats, weapons, or aura trails.', descVi: 'Sở hữu 8+ món mũ, vũ khí hoặc hào quang.', rewardCoins: 150, iconFrame: 5 },
  { id: 'lily_hopper', title: 'Pond Acrobat', titleVi: 'Mèo Nhảy Lá Sen', desc: 'Cross the pond once in Lily Pad Hop.', descVi: 'Qua ao một lần trong Nhảy Lá Sen.', rewardCoins: 35, iconFrame: 9 },
  { id: 'golden_frog_ace', title: 'Golden Frog Ace', titleVi: 'Cao Thủ Ao Sen', desc: 'Score 350+ in Lily Pad Hop.', descVi: 'Đạt 350+ điểm trong Nhảy Lá Sen.', rewardCoins: 75, iconFrame: 6 },
  { id: 'magma_cracker', title: 'Shell Smith', titleVi: 'Thợ Rèn Lửa', desc: 'Defeat Pyroclast in Ch.6-3.', descVi: 'Đánh bại Rùa Dung Nham ở màn 6-3.', rewardCoins: 110, iconFrame: 3 },
  { id: 'frost_thawer', title: 'Popsicle Knight', titleVi: 'Hiệp Sĩ Băng', desc: 'Defeat Lord Shiver in Ch.7-3.', descVi: 'Đánh bại Lãnh Chúa Cánh Cụt ở màn 7-3.', rewardCoins: 140, iconFrame: 6 },
  { id: 'star_scholar', title: 'Starlight Scholar', titleVi: 'Học Giả Ánh Sao', desc: 'Defeat Grand Orbis in Ch.8-3.', descVi: 'Đánh bại Cú Thiên Văn ở màn 8-3.', rewardCoins: 160, iconFrame: 7 },
  { id: 'reef_gourmet', title: 'Reef Sous-Chef', titleVi: 'Phụ Bếp San Hô', desc: 'Defeat Kraken Chef in Ch.9-3.', descVi: 'Đánh bại Bếp Trưởng Bạch Tuộc ở màn 9-3.', rewardCoins: 190, iconFrame: 1 },
  { id: 'sky_champion', title: 'Sky Palace Legend', titleVi: 'Huyền Thoại Thiên Cung', desc: 'Defeat Aurelion Whisker in Ch.10-3.', descVi: 'Đánh bại Rồng Mèo Thiên Giới ở màn 10-3.', rewardCoins: 300, iconFrame: 6 },
  { id: 'boss_rush_legend', title: 'Gauntlet Grandmaster', titleVi: 'Bá Chủ Đấu Trùm', desc: 'Clear all 10 bosses in Boss Rush!', descVi: 'Hạ toàn bộ 10 trùm trong Đấu Trùm!', rewardCoins: 350, iconFrame: 6 },
  { id: 'fish_master_40', title: 'Grand Angler', titleVi: 'Vua Câu Cá', desc: 'Discover 30+ unique fish species in Fishdex.', descVi: 'Khám phá 30+ loài cá khác nhau trong Sổ Cá.', rewardCoins: 250, iconFrame: 7 },
  { id: 'tet_fashionista', title: 'Festival Stylist', titleVi: 'Sành Điệu Mùa Tết', desc: 'Own 3+ seasonal or Tết festival hats.', descVi: 'Sở hữu 3+ chiếc mũ Tết hoặc lễ hội.', rewardCoins: 150, iconFrame: 5 },
  { id: 'season_traveler', title: 'Four-Season Cat', titleVi: 'Mèo Du Xuân', desc: 'Switch the sanctuary season mood.', descVi: 'Đổi mùa lễ hội cho khu vườn mèo.', rewardCoins: 90, iconFrame: 9 },
  { id: 'home_sweet_meow', title: 'Home Sweet Meow', titleVi: 'Tổ Ấm Mèo Cưng', desc: 'Step inside your Cozy Cat Cottage.', descVi: 'Bước vào thăm Nhà Mèo ấm cúng.', rewardCoins: 45, iconFrame: 2 },
  { id: 'interior_designer', title: 'Cozy Decorator Pro', titleVi: 'Kiến Trúc Sư Nhà Mèo', desc: 'Reach 110+ Cozy Score or place 6+ furniture.', descVi: 'Đạt 110+ điểm Ấm Cúng hoặc đặt 6+ nội thất.', rewardCoins: 130, iconFrame: 9 },
  { id: 'crystal_delver', title: 'Crystal Delver', titleVi: 'Thợ Mỏ Pha Lê', desc: 'Mine 5 ore veins or reach Cavern Floor 3.', descVi: 'Đào 5 mỏ quặng hoặc xuống Tầng 3 Hang Đá.', rewardCoins: 70, iconFrame: 0 },
  { id: 'geode_cracker', title: 'Geode Cracker', titleVi: 'Vua Đập Geode', desc: 'Crack open your first Lucky Crystal Geode.', descVi: 'Đập vỡ viên đá Geode pha lê đầu tiên.', rewardCoins: 90, iconFrame: 6 },
  { id: 'relic_curator', title: 'Relic Curator', titleVi: 'Giám Tuyển Cổ Vật', desc: 'Discover 4+ underground Museum Relics.', descVi: 'Khám phá 4+ Cổ Vật Bảo Tàng dưới lòng đất.', rewardCoins: 180, iconFrame: 7 },
  { id: 'origami_skipper', title: 'Origami Skipper', titleVi: 'Thuyền Trưởng Giấy', desc: 'Finish a race in Paper Boat Regatta.', descVi: 'Về đích trong cuộc Đua Thuyền Giấy.', rewardCoins: 65, iconFrame: 4 },
  { id: 'zen_pruner', title: 'Zen Bonsai Master', titleVi: 'Nghệ Nhân Bonsai', desc: 'Trim a bonsai to 85%+ harmony.', descVi: 'Cắt tỉa một chậu bonsai đạt 85%+ hài hòa.', rewardCoins: 75, iconFrame: 9 },
  { id: 'kitten_keeper', title: 'Kitten Nurturer', titleVi: 'Bảo Mẫu Mèo Con', desc: 'Adopt your first tiny sanctuary kitten!', descVi: 'Nhận nuôi bé mèo con đầu tiên trong vườn!', rewardCoins: 70, iconFrame: 2 },
  { id: 'festival_host', title: 'Evening Festival Host', titleVi: 'Chủ Tiệc Đêm Rằm', desc: 'Host any rotating Sanctuary Festival.', descVi: 'Tổ chức một Lễ Hội Đêm tại khu vườn.', rewardCoins: 85, iconFrame: 6 },
  { id: 'memory_keeper', title: 'Memory Keeper', titleVi: 'Lưu Giữ Kỷ Niệm', desc: 'Save a Polaroid snapshot to your Scrapbook.', descVi: 'Lưu một tấm ảnh Polaroid vào Sổ Kỷ Niệm.', rewardCoins: 60, iconFrame: 5 },
  { id: 'weekly_challenger', title: 'Weekly Medalist', titleVi: 'Huy Chương Tuần', desc: 'Earn a medal in the Weekly Challenge Arena.', descVi: 'Đạt huy chương tại Đấu Trường Hàng Tuần.', rewardCoins: 140, iconFrame: 6 },
  { id: 'grand_prestige', title: 'Starlight Prestige', titleVi: 'Danh Vọng Ánh Sao', desc: 'Reach 5+ Mastery Prestige Stars or 1 Crown.', descVi: 'Đạt 5+ Sao Danh Vọng hoặc 1 Vương Miện.', rewardCoins: 220, iconFrame: 6 },
];

export const ACHIEVEMENT_MAP = Object.fromEntries(
  ACHIEVEMENTS.map((a) => [a.id, a]),
) as Record<string, AchievementDef>;
