import { AppPressable as TouchableOpacity } from '@/components/elements/touch-feedback';
import { StatusBar } from 'expo-status-bar';
import { BaseIcon } from '@/components/elements/base-icon';
import { ActivityIndicator, Animated, Image, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthSession } from '@neup/auth/AuthSessionProvider';
import { useUserInfo } from '@neup/auth/auth';
import { getProfile, getInitials } from '@neup/auth/user-info';
import { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Text } from '@neup/components/ui/text';
import theme from '@base/theme.json';
import { HeaderFloating } from '@neup/components/ui/header';
import * as WebBrowser from 'expo-web-browser';
import { CardGroup, CardGroupItem } from '@/components/elements/card-group';
import { useAppTheme } from '@neup/core/theme/AppThemeProvider';
import { useTabReselect } from '@/data/tab-reselect';

const TAB_DOUBLE_TAP_INTERVAL_MS = 350;

export default function Profile() {
  const { colors } = useAppTheme();
  const user = useUserInfo();
  const { loading, error, retry, profile: authProfile } = useAuthSession();
  const profile = getProfile(user);
  const authenticated = user.isAuthenticated;
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const lastProfile = useRef(profile);
  const lastAuthenticated = useRef(authenticated);
  const router = useRouter();
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  const lastTabPressAt = useRef(0);
  useTabReselect('profile', () => {
    const now = Date.now();
    if (now - lastTabPressAt.current <= TAB_DOUBLE_TAP_INTERVAL_MS) {
      lastTabPressAt.current = 0;
      router.push('/switch');
      return;
    }
    lastTabPressAt.current = now;
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  });
  if (!loading) {
    lastProfile.current = profile;
    lastAuthenticated.current = authenticated;
  }
  const displayedProfile = loading && lastAuthenticated.current ? lastProfile.current : profile;
  const displayedAuthenticated = loading && lastAuthenticated.current ? true : authenticated;
  const initials = displayedProfile.name || displayedProfile.neupid
    ? (displayedProfile.name || displayedProfile.neupid || '?').split(/\s+/).map((part) => Array.from(part)[0]).slice(0, 2).join('').toUpperCase()
    : getInitials(user) || '?';
  const displayName = displayedProfile.name || displayedProfile.neupid || (displayedAuthenticated ? 'Your account' : error ? 'Account unavailable' : 'Guest User');
  return <SafeAreaView style={[s.safe, { backgroundColor: colors.background }]} edges={['top']}><StatusBar style="dark" /><HeaderFloating scrollY={scrollY} headerHeight={headerHeight}><Text name="title2" size={20} lineHeight={27} numberOfLines={1}>{displayName}</Text></HeaderFloating><Animated.ScrollView ref={scrollRef} contentContainerStyle={s.content} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void retry()} />} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: false })} scrollEventThrottle={100}>
    <View style={s.identityRow} onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.y + event.nativeEvent.layout.height)}>
      <View style={[s.avatar, { backgroundColor: colors.accent, borderColor: colors['background-card'] }]}>{displayedProfile.image && failedImage !== displayedProfile.image ? <Image source={{ uri: displayedProfile.image }} style={s.avatarImage} onError={() => setFailedImage(displayedProfile.image)} /> : <Text style={[s.avatarText, { color: colors['accent--foreground'] }]}>{initials}</Text>}</View>
    </View>
    <View style={s.details}>
      <View style={s.nameRow}><Text name="title">{displayName}</Text>{loading && <ActivityIndicator size="small" color={colors.accent} />}</View>
      {displayedProfile.neupid && <Text name="caption" style={s.handle}>@{displayedProfile.neupid.replace(/^@/, '')}</Text>}
      {error && <TouchableOpacity onPress={() => void retry()}><Text name="propertyError">{error} Tap to retry.</Text></TouchableOpacity>}
    </View>
    {!loading && !displayedAuthenticated && <TouchableOpacity style={[s.authCard, { backgroundColor: colors['background-card'] }]} activeOpacity={0.8} onPress={() => router.push('/auth')}><View style={s.authCopy}><Text name="title3" color={colors.text} style={s.authTitle}>Sign In / Sign Up for Better Experience.</Text><Text name="regular" color={colors.muted} style={s.authSubtitle}>With Sign In, You can request visits and make inquiries.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity>}
    <Text name="title2" color={colors.text} style={s.sectionHeading}>Properties</Text><CardGroup style={s.leads}>{[['Listed Properties', 'Properties listed by you.', '/profile/properties/listed'], ['My Properties', 'Properties owned by you.', '/profile/properties/mine'], ['Saved Properties', 'Properties you saved for later.', '/profile/properties/saved'], ['Collections', 'Organize properties into collections.', '/properties/collections']].map(([title, subtitle, route]) => <CardGroupItem key={title} style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push(route as '/profile/properties/listed' | '/profile/properties/mine' | '/profile/properties/saved' | '/properties/collections')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="home" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>{title}</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>{subtitle}</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>)}</CardGroup>
    <Text name="title2" color={colors.text} style={s.sectionHeading}>Referrals</Text><CardGroup style={s.leads}>{[['My Referral Profile', 'Manage your referral details and rewards.', '/referrals/profile'], ['Leads referred by Me', 'View the leads you have referred.', '/referrals'], ['Post a new referral', 'Refer someone who is ready to move.', '/referrals/create']].map(([title, subtitle, route]) => <CardGroupItem key={title} style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push(route as '/referrals' | '/referrals/profile' | '/referrals/create')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="referrer" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>{title}</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>{subtitle}</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>)}</CardGroup>
    <Text name="title2" color={colors.text} style={s.sectionHeading}>Leads and Activities</Text><CardGroup style={s.leads}>{[['My Leads', 'See the leads shared with you.', '/profile/leads/my'], ['Team Leads', 'See all the leads your team is working on.', '/profile/leads/team'], ['Base Leads', "See the base leads you can access.", '/profile/leads/base']].map(([title, subtitle, route]) => <CardGroupItem key={title} style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push(route as '/profile/leads/my' | '/profile/leads/team' | '/profile/leads/base')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="home" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>{title}</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>{subtitle}</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>)}</CardGroup>
    {displayedAuthenticated && <>
      <Text name="title2" color={colors.text} style={s.sectionHeading}>Inquiries</Text><CardGroup style={s.leads}><CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push('/profile/inquiries')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="comments" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Inquiries</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>View messages about properties you represent.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem></CardGroup>
      <Text name="title2" color={colors.text} style={s.sectionHeading}>Account</Text><CardGroup style={s.leads}>
        <CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push('/updates')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="bell" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Updates</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>Stay up to date with your account activity.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>
        <CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => void WebBrowser.openBrowserAsync('https://neupgroup.com/account/security')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="secured" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Security</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>Manage your account security.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>
        <CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push('/switch')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="home" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Switch</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>Switch the account profile you are working from.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>
        <CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push({ pathname: '/auth', params: { step: 'signout' } })}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="exit" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Sign Out</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>Sign out of your NeupID account.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>
      </CardGroup>
    </>}
    <Text name="title2" color={colors.text} style={s.sectionHeading}>App</Text><CardGroup style={s.leads}>
      <CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push('/profile/activity')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="location" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Activity</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>Review location activity saved on this device.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>
      <CardGroupItem style={s.leadCard}><TouchableOpacity style={s.leadPressable} activeOpacity={0.8} onPress={() => router.push('/settings')}><View style={[s.leadIcon, { backgroundColor: colors["accent--subtle"] }]}><BaseIcon name="settings" size={18} color={colors.accent} /></View><View style={s.leadCopy}><Text name="title3" color={colors.text}>Settings</Text><Text name="regular" color={colors.muted} style={s.leadSubtitle}>Manage your app preferences.</Text></View><BaseIcon name="arrow-left" rotation={180} size={15} color={colors.muted} /></TouchableOpacity></CardGroupItem>
    </CardGroup>
  </Animated.ScrollView></SafeAreaView>;
}

const s = StyleSheet.create({
  safe:{flex:1},content:{paddingTop: theme.spacing.space20,paddingBottom: theme.spacing.space28},topBar:{ paddingHorizontal: theme.spacing.space20, paddingTop: theme.spacing.space20, paddingBottom: theme.spacing.space16, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.space14 },identityRow:{height:88,paddingHorizontal: theme.spacing.space20,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},avatar:{width:88,height:88,borderRadius:44,backgroundColor:'#173d35',borderWidth:5,borderColor:'#fff',alignItems:'center',justifyContent:'center',marginTop: theme.spacing.space0},avatarImage:{width:'100%',height:'100%',borderRadius:44},avatarText:{color:'#d6e3ca',fontWeight:'900',fontSize:25},details:{paddingHorizontal: theme.spacing.space20},nameRow:{flexDirection:'row',alignItems:'center',gap: theme.spacing.space8},verified:{color:'#4c9b75'},handle:{marginTop: theme.spacing.space2},bio:{color:'#29443d',fontSize:15,lineHeight:22,marginTop: theme.spacing.space17},metaRow:{flexDirection:'row',gap: theme.spacing.space18,marginTop: theme.spacing.space14,flexWrap:'wrap'},meta:{color:'#5f756d',fontSize:13},stats:{flexDirection:'row',gap: theme.spacing.space22,marginTop: theme.spacing.space17},stat:{color:'#70817c',fontSize:14},statStrong:{color:'#173d35',fontWeight:'900'},sectionHeading:{marginHorizontal: theme.spacing.space20,marginTop: theme.spacing.space25,marginBottom: theme.spacing.space8},authCard:{marginHorizontal: theme.spacing.space20,marginTop: theme.spacing.space20,padding: theme.spacing.space16,borderRadius:24,flexDirection:'row',alignItems:'center'},authCopy:{flex:1},authTitle:{},authSubtitle:{marginTop: theme.spacing.space6},leads:{marginHorizontal: theme.spacing.space20,marginTop: theme.spacing.space8},leadCard:{padding:0},leadPressable:{padding: theme.spacing.space16,flexDirection:'row',alignItems:'center'},leadIcon:{width:42,height:42,borderRadius:15,alignItems:'center',justifyContent:'center'},leadCopy:{flex:1,marginLeft: theme.spacing.space12,alignItems:'flex-start'},leadSubtitle:{marginTop: theme.spacing.space1},
  compactLeadCard:{padding: theme.spacing.space11}, compactLeadIcon:{width:38,height:38,borderRadius:11}, compactLeadIconText:{fontSize:19}, compactLeadCopy:{marginLeft: theme.spacing.space11}, compactLeadTitle:{fontSize:14}, compactLeadSubtitle:{marginTop: theme.spacing.space3}, compactLeadChevron:{fontSize:23,marginLeft: theme.spacing.space8}
});
