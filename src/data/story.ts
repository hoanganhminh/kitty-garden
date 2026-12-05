/**
 * Portrait indices in `portraits_sheet.png`:
 * 0 = mochi_happy, 1 = mochi_fierce, 2 = grandpa_biscuit, 3 = baron_crow,
 * 4 = crown_emblem, 5 = sesame, 6 = matcha, 7 = cloud
 */
export interface StoryBeat {
  speaker: string;
  speakerVi: string;
  color: string;
  artKey: 'art_story_crow' | 'art_title_hero' | 'art_ending_feast';
  portraitFrame: number;
  text: string;
  textVi: string;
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
