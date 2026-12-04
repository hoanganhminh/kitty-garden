export interface StoryBeat {
  speaker: string;
  speakerVi: string;
  color: string;
  artKey: 'art_story_crow' | 'art_title_hero';
  text: string;
  textVi: string;
}

export const PROLOGUE_BEATS: readonly StoryBeat[] = [
  {
    speaker: 'Narrator',
    speakerVi: 'Người Kể Chuyện',
    color: '#ffd57a',
    artKey: 'art_story_crow',
    text: 'Every autumn in Willow Pond Garden, the shimmering Golden Sardine Crown calls joyful schools of fish to the Sunset Feast...',
    textVi: 'Mỗi mùa thu ở Vườn Ao Liễu, Vương Miện Cá Mòi Hoàng Kim lại gọi từng đàn cá lấp lánh về dự Tiệc Hoàng Hôn...',
  },
  {
    speaker: 'Baron Crow',
    speakerVi: 'Nam Tước Quạ',
    color: '#b8a8d8',
    artKey: 'art_story_crow',
    text: 'CAW-HA-HA! Shiny fish hat belongs to ME now! It matches my magnificent beak. Farewell, pudgy garden fuzzballs!',
    textVi: 'QUẠ-HA-HA! Chiếc mũ cá lấp lánh giờ là của TA! Hợp với chiếc mỏ tuyệt đẹp này quá đi. Tạm biệt lũ mèo ú!',
  },
  {
    speaker: 'Grandpa Biscuit',
    speakerVi: 'Ông Nội Bánh Quy',
    color: '#f7d8a8',
    artKey: 'art_title_hero',
    text: 'Hmph... Mochi, put on my old knight helmet and take this bamboo rod. Catch fresh fish to grow strong, recruit stray friends, and bring dinner home!',
    textVi: 'Hừm... Mochi, đội chiếc mũ hiệp sĩ cũ của ông và cầm cần trúc này đi. Câu cá lấy sức, chiêu mộ đồng đội và đòi lại bữa tối nào!',
  },
  {
    speaker: 'Mochi',
    speakerVi: 'Mochi',
    color: '#f8a64d',
    artKey: 'art_title_hero',
    text: 'Meow!! (Wait... this helmet is kinda heavy... okay, FOR THE SARDINES!!)',
    textVi: 'Meooo!! (Khoan... cái mũ hơi nặng nha... thôi kệ, VÌ CÁ MÒI!!)',
  },
];
