/**
 * Portrait indices in `portraits_sheet.png` (`portraitSheet: 'portraits'`, default):
 * 0 = mochi_happy, 1 = mochi_fierce, 2 = grandpa_biscuit, 3 = baron_crow,
 * 4 = crown_emblem, 5 = sesame (also used for tuxedo pal Nori), 6 = matcha, 7 = cloud
 *
 * Portrait indices in `boss_portraits_sheet.png` (`portraitSheet: 'boss_portraits'`):
 * 0 = king_slime, 1 = admiral_crab, 2 = ronin_raccoon, 3 = emperor_seagull
 *
 * Portrait indices in `boss_portraits_2.png` (`portraitSheet: 'boss_portraits_2'`):
 * 0 = magma_tortoise (Pyroclast), 1 = yeti_penguin (Lord Shiver)
 *
 * Portrait indices in `boss_portraits_3.png` (`portraitSheet: 'boss_portraits_3'`):
 * 0 = astral_owl (Grand Orbis), 1 = kraken_chef (Kraken Chef), 2 = celestial_dragon (Aurelion Whisker)
 */
export type PortraitSheetKey = 'portraits' | 'boss_portraits' | 'boss_portraits_2' | 'boss_portraits_3';

export type StoryArtKey =
  | 'art_story_crow'
  | 'art_title_hero'
  | 'art_ending_feast'
  | 'story_ch2_aqueduct'
  | 'story_ch3_harbor'
  | 'story_ch4_sakura'
  | 'story_ch6_volcano'
  | 'story_ch7_glacier'
  | 'story_ch8_starlight'
  | 'story_ch9_coral'
  | 'story_ch10_sky';

export interface StoryBeat {
  speaker: string;
  speakerVi: string;
  color: string;
  artKey: StoryArtKey;
  portraitFrame: number;
  portraitSheet?: PortraitSheetKey;
  text: string;
  textVi: string;
}

export interface BossBanterEntry {
  speakerEn: string;
  speakerVi: string;
  portraitFrame: number;
  portraitSheet: PortraitSheetKey;
  color: string;
  lineEn: string;
  lineVi: string;
}

export const PROLOGUE_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'art_story_crow',
    portraitFrame: 4,
    text: 'Every autumn in Willow Pond Garden, the shimmering Golden Sardine Crown calls joyful schools of fish to the Sunset Feast...',
    textVi: 'Mỗi độ thu về ở Vườn Ao Liễu, Vương Miện Cá Mòi Hoàng Kim lại gọi từng đàn cá lấp lánh về chung vui Tiệc Hoàng Hôn...',
  },
  {
    speaker: 'Baron Crow',
    speakerVi: 'Nam Tước Quạ',
    color: '#b8a8d8',
    artKey: 'art_story_crow',
    portraitFrame: 3,
    text: 'CAW-HA-HA! Shiny fish hat belongs to ME now! It flatters my magnificent beak. Toodles, plump garden fuzzballs!',
    textVi: 'QUẠ-HA-HA! Chiếc mũ cá lấp lánh giờ là của TA! Quá hợp với chiếc mỏ cực phẩm này. Bái bai mấy cục bông ú nu nhé!',
  },
  {
    speaker: 'Sesame',
    speakerVi: 'Mè Đen',
    color: '#9cb2d9',
    artKey: 'art_story_crow',
    portraitFrame: 5,
    text: 'I would’ve ambushed him, captain... truly! Except I was mid-stealth-training behind a buttercup. Very classified.',
    textVi: 'Suýt nữa em đã phục kích hắn rồi đội trưởng... thật đấy! Tiếc là em đang luyện tàng hình sau bụi cỏ. Tuyệt mật lắm.',
  },
  {
    speaker: 'Grandpa Biscuit',
    speakerVi: 'Ông Nội Bánh Quy',
    color: '#f7d8a8',
    artKey: 'art_title_hero',
    portraitFrame: 2,
    text: '*yawn* Remember the pond proverb: a patient paw lands the fattest carp... and the loudest crow always drops the snacks.',
    textVi: '*ngáp* Nhớ câu cổ ngữ bên ao nhé cháu: chân mèo kiên nhẫn câu được cá chép béo... còn quạ ồn ào kiểu gì cũng rớt đồ ăn.',
  },
  {
    speaker: 'Grandpa Biscuit',
    speakerVi: 'Ông Nội Bánh Quy',
    color: '#f7d8a8',
    artKey: 'art_title_hero',
    portraitFrame: 2,
    text: 'Wear my old knight helmet and take this bamboo rod, Mochi. Fish up tasty fuel, rally our stray pals, and bring dinner home!',
    textVi: 'Đội chiếc mũ hiệp sĩ cũ của ông và cầm cần trúc này đi, Mochi. Câu cá tẩm bổ, rủ hội mèo lang thang, rồi rước bữa tối về nhà!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'art_title_hero',
    portraitFrame: 1,
    text: 'Meow!! (Whoa... this helmet is kinda heavy... okay, one braincell fully locked in. FOR THE SARDINES!!)',
    textVi: 'Meooo!! (Ủa... cái mũ hơi nặng nha... thôi kệ, bật hết một tế bào não cam lên nào. VÌ ĐÀN CÁ MÒI!!)',
  },
];

export const BOSS_BANTER_CH1: readonly StoryBeat[] = [
  {
    speaker: 'Baron Crow',
    speakerVi: 'Nam Tước Quạ',
    color: '#b8a8d8',
    artKey: 'art_story_crow',
    portraitFrame: 3,
    text: 'CAW! You waddled all the way up Belltower Perch in a tin bucket?! My feathers are trembling... from laughing!',
    textVi: 'QUẠ! Lạch bạch leo tận Tháp Chuông mà đội nguyên cái xô sắt trên đầu hả?! Lông ta run hết cả lên... vì mắc cười!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'art_title_hero',
    portraitFrame: 1,
    text: 'It’s a VINTAGE helmet! Hand over the Sardine Crown before my tummy growls louder than your caw!',
    textVi: 'Mũ cổ điển xịn đấy nhé! Mau trả Vương Miện Cá Mòi đây, trước khi bụng ta réo to hơn cả tiếng quạ kêu!',
  },
];

export const VICTORY_STORY_CH1: readonly StoryBeat[] = [
  {
    speaker: 'Baron Crow',
    speakerVi: 'Nam Tước Quạ',
    color: '#b8a8d8',
    artKey: 'art_story_crow',
    portraitFrame: 3,
    text: 'ACK—my dramatic cape! Fine, keep the spare glitter! Emperor Seagull flew the REAL crown past Mossy Aqueduct—CAW-tcha later!',
    textVi: 'Á—áo choàng ngầu lòi của ta! Thôi trả lại đống kim tuyến này đấy! Hoàng Đế Hải Âu mang vương miện THẬT qua Cống Đá Rêu rồi—quạ-gặp lại sau!',
  },
  {
    speaker: 'Matcha',
    speakerVi: 'Matcha',
    color: '#a8d47b',
    artKey: 'art_title_hero',
    portraitFrame: 6,
    text: 'My word, what a featherstorm. Still, the pond gleams brighter already! Warm chamomile tea and grilled sardines, anyone?',
    textVi: 'Chà, bão lông bay mù mịt luôn. May mà mặt ao đã lấp lánh trở lại rồi! Cả đội làm ấm trà hoa cúc với cá mòi nướng nhé?',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'art_title_hero',
    portraitFrame: 0,
    text: 'Purrrr... Sunset Feast is saved for tonight! After one tiny nap, we march straight toward Mossy Aqueduct!',
    textVi: 'Grừừừ... Tiệc Hoàng Hôn tối nay coi như ổn áp! Ngủ nướng một giấc xíu xiu rồi cả đội thẳng tiến Cống Đá Rêu nhé!',
  },
];

export const CH2_AQUEDUCT_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'story_ch2_aqueduct',
    portraitFrame: 4,
    portraitSheet: 'portraits',
    text: 'Beyond Sunset Gate, silver scales glitter down the misty, ivy-draped waterfalls of Mossy Aqueduct...',
    textVi: 'Qua Cổng Hoàng Hôn, từng vảy bạc lấp lánh dẫn lối tới thác nước phủ rêu mờ sương ở Cầu Đá Rêu...',
  },
  {
    speaker: 'King Mudslime',
    speakerVi: 'Vua Slime Bùn',
    color: '#7be895',
    artKey: 'story_ch2_aqueduct',
    portraitFrame: 0,
    portraitSheet: 'boss_portraits',
    text: 'BLORP! Halt, dry paws! This shiny moss crown is TOTALLY mine—finders keepers! Now enjoy a royal splash!',
    textVi: 'BỌP! Dừng lại, mèo khô ráo! Vương miện rêu lấp lánh này là CỦA TA—nhặt được là lấy! Xem cú té nước đây!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch2_aqueduct',
    portraitFrame: 1,
    portraitSheet: 'portraits',
    text: 'HEY!! My knight boots are soggy now! Keep your wobbly algae hat—just step aside before I pop you!',
    textVi: 'NÀY!! Ủng hiệp sĩ của ta ướt nhẹp rồi! Giữ lấy cái mũ rong biển núng nính đi—tránh đường mau!',
  },
];

export const CH3_HARBOR_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Sesame',
    speakerVi: 'Mè Đen',
    color: '#9cb2d9',
    artKey: 'story_ch3_harbor',
    portraitFrame: 5,
    portraitSheet: 'portraits',
    text: 'Look at those sardine crates on Sunset Harbor, captain! My tuxedo was practically tailored for a pier raid.',
    textVi: 'Nhìn đống thùng cá mòi dọc Bến Hoàng Hôn kìa đội trưởng! Bộ vest của em sinh ra để đột kích cầu tàu đấy.',
  },
  {
    speaker: 'Admiral Pinch',
    speakerVi: 'Đô Đốc Càng Sắt',
    color: '#ff9370',
    artKey: 'story_ch3_harbor',
    portraitFrame: 1,
    portraitSheet: 'boss_portraits',
    text: '*clicks spyglass* SNIP-SNAP! Unlicensed whiskers on my dock! Pay the maritime tax: ALL your sardines!',
    textVi: '*soi ống nhòm* CẠP-CẠP! Ria mèo không giấy phép trên bến ta! Nộp thuế hàng hải ngay: TOÀN BỘ cá mòi!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch3_harbor',
    portraitFrame: 1,
    portraitSheet: 'portraits',
    text: 'Tax?! On LUNCH?! That’s illegal in every garden! Nori, guard the fish crates—I’m bapping that brass crab!',
    textVi: 'Đánh thuế?! Lên BỮA TRƯA?! Phạm luật toàn khu vườn nhé! Nori giữ thùng cá—để ta bốp tên cua sắt kia!',
  },
];

export const CH4_SAKURA_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'story_ch4_sakura',
    portraitFrame: 4,
    portraitSheet: 'portraits',
    text: 'Soft cherry blossoms drift past glowing stone lanterns as Mochi’s squad steps onto quiet Sakura Bridge...',
    textVi: 'Cánh anh đào khẽ bay qua hàng đèn đá lung linh khi đội Mochi đặt chân lên Cầu Anh Đào yên tĩnh...',
  },
  {
    speaker: 'Ronin Raccoon',
    speakerVi: 'Gấu Mèo Lãng Khách',
    color: '#ffb8d0',
    artKey: 'story_ch4_sakura',
    portraitFrame: 2,
    portraitSheet: 'boss_portraits',
    text: '*draws grilled sardine skewer* The petals whisper your name, knight. Did you come to duel... or buy yakitori?',
    textVi: '*rút xiên cá mòi nướng* Hoa rơi gọi tên ngươi, hiệp sĩ. Ngươi tới quyết đấu... hay mua xiên nướng?',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch4_sakura',
    portraitFrame: 0,
    portraitSheet: 'portraits',
    text: 'Ooh, extra crispy—WAIT, focus! One braincell! No buying skewers until Emperor Seagull returns the Crown!',
    textVi: 'Ôi giòn rụm quá—KHOAN, tập trung! Một tế bào não! Không mua xiên nướng tới khi đòi được Vương Miện!',
  },
];

export const ENDING_FEAST_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'art_ending_feast',
    portraitFrame: 4,
    text: 'With Emperor Seagull tumbling into a pile of feathers, the gleaming Golden Sardine Crown returned home to Willow Pond Garden!',
    textVi: 'Hoàng Đế Hải Âu lăn lông lốc rút chạy, Vương Miện Cá Mòi Hoàng Kim cuối cùng đã trở về mái nhà Vườn Ao Liễu!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'art_ending_feast',
    portraitFrame: 0,
    text: 'Hehe... this crown is SO much lighter than the iron helmet! Who wants extra-crispy sunset sardines?!',
    textVi: 'Hihi... vương miện nhẹ hơn hẳn cái mũ sắt kia! Ai ăn thêm xiên cá mòi nướng giòn rụm hoàng hôn nào?!',
  },
  {
    speaker: 'Cloud',
    speakerVi: 'Mây Bông',
    color: '#e6dccf',
    artKey: 'art_ending_feast',
    portraitFrame: 7,
    text: 'Deliver three directly to my cardboard box, captain. And... invite the grumpy crow peeking behind that tree. He brought a napkin.',
    textVi: 'Giao ba con thẳng vào thùng carton của mình nhé đội trưởng. À... mời luôn tên quạ quạu núp sau gốc cây kia đi. Hắn mang cả khăn ăn kìa.',
  },
  {
    speaker: 'Baron Crow',
    speakerVi: 'Nam Tước Quạ',
    color: '#b8a8d8',
    artKey: 'art_ending_feast',
    portraitFrame: 3,
    text: 'H-Hmph! *caw* ...Only one skewer. Purely for diplomatic quality inspection. (...okay, maybe two.)',
    textVi: 'H-Hừm! *quạ* ...Một xiên thôi đấy. Thuần túy để kiểm định ngoại giao. (...thôi được, cho hai xiên.)',
  },
];

export const CH6_VOLCANO_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'story_ch6_volcano',
    portraitFrame: 4,
    portraitSheet: 'portraits',
    text: 'Beyond the belfry clouds, a cozy smoky aroma drifts down the glowing basalt steps of Volcano Forge...',
    textVi: 'Qua tầng mây tháp chuông, mùi cá nướng thơm lừng bay xuống bậc thang đá đỏ ở Lò Rèn Núi Lửa...',
  },
  {
    speaker: 'Pyroclast',
    speakerVi: 'Rùa Dung Nham',
    color: '#ff9c54',
    artKey: 'story_ch6_volcano',
    portraitFrame: 0,
    portraitSheet: 'boss_portraits_2',
    text: 'GRUMBLE! Step back, soft paws! My shell kiln is baking extra-crispy volcanic sardines—no peeking!',
    textVi: 'GẦM! Lùi lại, mèo chân mềm! Lò mai của ta đang nướng cá mòi núi lửa giòn rụm—cấm nhìn trộm!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch6_volcano',
    portraitFrame: 1,
    portraitSheet: 'portraits',
    text: 'Whoa, crispier than Grandpa’s grill?! Wait—you used OUR recipe! Prepare for a polite taste-test!',
    textVi: 'Ủa, giòn hơn bếp Ông Nội luôn hả?! Khoan—công thức CỦA TỤI TA mà! Chuẩn bị cho cuộc thử vị đi!',
  },
];

export const CH7_GLACIER_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Matcha',
    speakerVi: 'Matcha',
    color: '#a8d47b',
    artKey: 'story_ch7_glacier',
    portraitFrame: 6,
    portraitSheet: 'portraits',
    text: 'Brrr... the northern lights are lovely above Frost Glacier, though my whiskers just turned crunchy.',
    textVi: 'Ứ ừ... cực quang trên Sông Băng đẹp thật đấy, mỗi tội ria mèo của mình sắp đông đá rồi.',
  },
  {
    speaker: 'Lord Shiver',
    speakerVi: 'Lãnh Chúa Cánh Cụt',
    color: '#9ceeff',
    artKey: 'story_ch7_glacier',
    portraitFrame: 1,
    portraitSheet: 'boss_portraits_2',
    text: '*hefts fish-popsicle* NOOT! Grilled fish is barbaric! Properly chilled glacial sushi reigns supreme!',
    textVi: '*vác kem cá khổng lồ* QUÁC! Cá nướng thô kệch lắm! Sushi ướp lạnh băng hà mới là chân ái!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch7_glacier',
    portraitFrame: 0,
    portraitSheet: 'portraits',
    text: 'Can’t we eat grilled fish AND sushi?! ...Fine, one braincell says bonk first, share dessert after!',
    textVi: 'Ăn cả cá nướng LẪN sushi không được hả?! ...Thôi kệ, đánh xong rồi cả hội cùng ăn tráng miệng!',
  },
];

export const CH8_STARLIGHT_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'story_ch8_starlight',
    portraitFrame: 4,
    portraitSheet: 'portraits',
    text: 'Ancient marble arches float beneath velvet galaxies where Starlight Ruin hums with cosmic dust...',
    textVi: 'Những vòm đá cổ lơ lửng giữa dải ngân hà tím thẫm, nơi Di Tích Ánh Sao ngân vang bụi sao...',
  },
  {
    speaker: 'Grand Orbis',
    speakerVi: 'Cú Thiên Văn',
    color: '#c4b0ff',
    artKey: 'story_ch8_starlight',
    portraitFrame: 0,
    portraitSheet: 'boss_portraits_3',
    text: '*squints at star chart* HOO! Mercury aligns with the Big Dipper... confirming my tuna is STILL lost!',
    textVi: '*nheo mắt soi bản đồ sao* HÚ! Sao Thủy thẳng hàng Bắc Đẩu... xác nhận hộp cá ngừ ta VẪN mất tích!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch8_starlight',
    portraitFrame: 1,
    portraitSheet: 'portraits',
    text: 'Did you check under your feathers?! Let us inspect your observatory—zero braincells, pure science!',
    textVi: 'Ngài kiểm tra dưới lớp lông chưa?! Cho tụi ta xem đài thiên văn đi—não ít nhưng khoa học nhiều!',
  },
];

export const CH9_CORAL_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Sesame',
    speakerVi: 'Mè Đen',
    color: '#9cb2d9',
    artKey: 'story_ch9_coral',
    portraitFrame: 5,
    portraitSheet: 'portraits',
    text: 'Captain, this submerged Coral Citadel smells like garlic butter! How does he sear fish underwater?!',
    textVi: 'Đội trưởng ơi, Thành San Hô ngập nước mà thơm mùi bơ tỏi! Sao hắn áp chảo cá dưới biển được hay vậy?!',
  },
  {
    speaker: 'Kraken Chef',
    speakerVi: 'Bếp Trưởng Bạch Tuộc',
    color: '#e2a6ff',
    artKey: 'story_ch9_coral',
    portraitFrame: 1,
    portraitSheet: 'boss_portraits_3',
    text: '*clangs six skillets* BONJOUR! Eight arms beat four paws! Face my Iron-Chef Coral Pan Duel!',
    textVi: '*gõ sáu cái chảo* XIN CHÀO! Tám vòi chấp bốn chân mèo! Đón nhận đại chiến Vua Đầu Bếp San Hô đây!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch9_coral',
    portraitFrame: 1,
    portraitSheet: 'portraits',
    text: 'Finally—a boss fight with FREE appetizers! Unleash the tiny spatula and flip that squid!',
    textVi: 'Cuối cùng cũng gặp trùm có món khai vị MIỄN PHÍ! Rút xẻng nhỏ ra lật chảo ông bạch tuộc nào!',
  },
];

export const CH10_SKY_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'story_ch10_sky',
    portraitFrame: 4,
    portraitSheet: 'portraits',
    text: 'Golden stairs pierce the apricot clouds into Sky Palace, bathed in warm eternal sunset light...',
    textVi: 'Bậc thang vàng xuyên qua tầng mây mơ dẫn tới Thiên Cung Hoàng Hôn rực rỡ ánh nắng ấm bất tận...',
  },
  {
    speaker: 'Aurelion Whisker',
    speakerVi: 'Rồng Mèo Thiên Giới',
    color: '#ffe47a',
    artKey: 'story_ch10_sky',
    portraitFrame: 2,
    portraitSheet: 'boss_portraits_3',
    text: 'Well trotted, little knight. Prove your squad’s heart to claim the Eternal Sunset Feast blessing!',
    textVi: 'Khá lắm, hiệp sĩ nhỏ bé. Hãy chứng tỏ trái tim cả đội để nhận phúc lành Tiệc Hoàng Hôn Vĩnh Cửu!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'story_ch10_sky',
    portraitFrame: 0,
    portraitSheet: 'portraits',
    text: 'Purrrr... a giant glowing sky-cat dragon! One friendly spar—then EVERYONE eats sardines together!',
    textVi: 'Grừừừ... một bác rồng mèo phát sáng khổng lồ! Đấu giao hữu một trận—rồi CẢ NHÀ cùng ăn cá mòi nhé!',
  },
];

export const BOSS_BANTER_BY_CHAPTER: Record<number, BossBanterEntry> = {
  1: {
    speakerEn: 'Baron Crow',
    speakerVi: 'Nam Tước Quạ',
    portraitFrame: 3,
    portraitSheet: 'portraits',
    color: '#b8a8d8',
    lineEn: 'CAW! You waddled up Belltower Perch in a tin bucket?! My feathers are shaking... from laughing!',
    lineVi: 'QUẠ! Lạch bạch leo tận Tháp Chuông mà đội xô sắt hả?! Lông ta run hết cả lên... vì mắc cười!',
  },
  2: {
    speakerEn: 'King Mudslime',
    speakerVi: 'Vua Slime Bùn',
    portraitFrame: 0,
    portraitSheet: 'boss_portraits',
    color: '#7be895',
    lineEn: 'BLORP! Bonk me and I become TWO slimes! My totally legitimate moss crown stays right here!',
    lineVi: 'BỌP! Đập ta là ta tách thành HAI đấy! Chiếc vương miện rêu “chính chủ” này ở yên đây nhé!',
  },
  3: {
    speakerEn: 'Admiral Pinch',
    speakerVi: 'Đô Đốc Càng Sắt',
    portraitFrame: 1,
    portraitSheet: 'boss_portraits',
    color: '#ff9370',
    lineEn: 'SNIP-SNAP! All harbor sardines are under crab tariff! Surrender your lunchbox, tin tabby!',
    lineVi: 'CẠP-CẠP! Cá mòi cảng này đều phải đóng thuế cua! Nộp hộp cơm trưa mau, mèo sắt ú nu!',
  },
  4: {
    speakerEn: 'Ronin Raccoon',
    speakerVi: 'Gấu Mèo Lãng Khách',
    portraitFrame: 2,
    portraitSheet: 'boss_portraits',
    color: '#ffb8d0',
    lineEn: 'Heh... my charcoal-grilled skewer blade never misses! Two coins per stick—or duel for free!',
    lineVi: 'Hừ... kiếm xiên cá nướng than của ta chưa từng trượt! Hai xu một xiên—hay đấu tay đôi?',
  },
  5: {
    speakerEn: 'Emperor Seagull',
    speakerVi: 'Hoàng Đế Hải Âu',
    portraitFrame: 3,
    portraitSheet: 'boss_portraits',
    color: '#ffe07d',
    lineEn: 'SQUAWK!! The Golden Sardine Crown matches my royal fluff! Every snack on earth belongs to ME!',
    lineVi: 'QUÁC!! Vương Miện Cá Mòi sinh ra cho bộ lông hoàng gia này! Mọi đồ ăn vặt đều là CỦA TA!',
  },
  6: {
    speakerEn: 'Pyroclast',
    speakerVi: 'Rùa Dung Nham',
    portraitFrame: 0,
    portraitSheet: 'boss_portraits_2',
    color: '#ff9c54',
    lineEn: 'GRUMBLE! My iron-hot shell never cracks! Wait till you taste extra-charred sardine slam!',
    lineVi: 'GẦM! Mai dung nham của ta cứng vô đối! Nếm thử cú dậm cá mòi nướng giòn khét lẹt đây!',
  },
  7: {
    speakerEn: 'Lord Shiver',
    speakerVi: 'Lãnh Chúa Cánh Cụt',
    portraitFrame: 1,
    portraitSheet: 'boss_portraits_2',
    color: '#9ceeff',
    lineEn: 'NOOT-NOOT! Behold my giant fish-popsicle! Chilled sushi crushes warm grilled fish!',
    lineVi: 'QUÁC-QUÁC! Xem cây kem cá khổng lồ này! Sushi đông lạnh chấp hết cá nướng nóng hổi!',
  },
  8: {
    speakerEn: 'Grand Orbis',
    speakerVi: 'Cú Thiên Văn',
    portraitFrame: 0,
    portraitSheet: 'boss_portraits_3',
    color: '#c4b0ff',
    lineEn: 'HOO-HOO! The stars foretold an orange tabby... and zero clues where my tuna tin went!',
    lineVi: 'HÚ-HÚ! Các vì sao tiên tri mèo cam sẽ tới... còn hộp cá ngừ của ta thì vẫn bặt vô âm tín!',
  },
  9: {
    speakerEn: 'Kraken Chef',
    speakerVi: 'Bếp Trưởng Bạch Tuộc',
    portraitFrame: 1,
    portraitSheet: 'boss_portraits_3',
    color: '#e2a6ff',
    lineEn: 'ORDER UP! Eight flying pans of reef fury! Your paws are totally under-seasoned!',
    lineVi: 'LÊN MÓN! Tám chiếc chảo bay siêu tốc! Đệm thịt của mấy nhóc còn thiếu gia vị lắm!',
  },
  10: {
    speakerEn: 'Aurelion Whisker',
    speakerVi: 'Rồng Mèo Thiên Giới',
    portraitFrame: 2,
    portraitSheet: 'boss_portraits_3',
    color: '#ffe47a',
    lineEn: 'Rise, small heroes! Show me the purr worthy of the Eternal Sunset Feast!',
    lineVi: 'Tiến lên, các hùng mèo! Hãy cho ta nghe tiếng gừ xứng tầm Tiệc Hoàng Hôn!',
  },
};
