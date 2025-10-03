import React from 'react';
import { View, Text, ScrollView, Image } from 'react-native';
import tw from 'tailwind-react-native-classnames';

const BannerSlider = ({ banners }) => {
  if (!tw) {
    console.error('Tailwind not loaded');
    return <Text>Styling error, please reload.</Text>;
  }

  if (!banners || banners.length === 0) return <Text style={tw`text-center text-black`}>No banners available.</Text>;

  return (
    <ScrollView horizontal style={tw`p-2.5 bg-white`} showsHorizontalScrollIndicator={false}>
      {banners.map((banner, index) => (
        <View key={index} style={tw`mr-2.5`}>
          <Image source={{ uri: banner.image_url || 'https://via.placeholder.com/300x100' }} style={tw`w-75 h-25 rounded-lg`} />
          <Text style={tw`text-center text-black mt-1`}>{banner.title}</Text>
        </View>
      ))}
    </ScrollView>
  );
};

export default BannerSlider;