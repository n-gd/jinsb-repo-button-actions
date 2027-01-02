// PC Icons: an app that does nothing. Its Info.plist tells iOS which icon a device has (see build.py). iOS only looks at
// apps that are installed. Written without Apple's SDK, so what is used of it is declared here.
typedef double CGFloat; typedef struct { CGFloat x, y, w, h; } CGRect;
#define BOOL _Bool
__attribute__((objc_root_class)) @interface NSObject + (id)alloc; - (id)init; + (id)new; @end
@interface NSString : NSObject @end
@interface NSConstantString : NSString @end
@interface UIResponder : NSObject @end
@interface UIColor : NSObject + (UIColor *)systemBackgroundColor; + (UIColor *)labelColor; @end
@interface UIFont : NSObject + (UIFont *)systemFontOfSize:(CGFloat)s; @end
@interface UIView : UIResponder - (id)initWithFrame:(CGRect)f; - (CGRect)bounds; - (void)addSubview:(UIView *)v; - (void)setBackgroundColor:(UIColor *)c; - (void)setAutoresizingMask:(unsigned long)m; @end
@interface UILabel : UIView - (void)setText:(NSString *)t; - (void)setNumberOfLines:(long)n; - (void)setTextAlignment:(long)a; - (void)setFont:(UIFont *)f; - (void)setTextColor:(UIColor *)c; @end
@interface UIScreen : NSObject + (UIScreen *)mainScreen; - (CGRect)bounds; @end
@interface UIViewController : UIResponder - (UIView *)view; - (void)viewDidLoad; @end
@interface UIWindow : UIView - (void)setRootViewController:(UIViewController *)c; - (void)makeKeyAndVisible; @end
@interface NSBundle : NSObject + (NSBundle *)mainBundle; - (NSString *)localizedStringForKey:(NSString *)k value:(NSString *)v table:(NSString *)t; @end
extern int UIApplicationMain(int, char **, NSString *, NSString *);
extern void *objc_autoreleasePoolPush(void);

@interface Page : UIViewController @end
@implementation Page
- (void)viewDidLoad {
    [super viewDidLoad]; UIView *view = [self view]; [view setBackgroundColor:[UIColor systemBackgroundColor]];
    CGRect b = [view bounds]; b.x = 32; b.w -= 64; UILabel *label = [[UILabel alloc] initWithFrame:b];
    [label setText:[[NSBundle mainBundle] localizedStringForKey:@"about" value:0 table:0]];
    [label setNumberOfLines:0]; [label setTextAlignment:1]; [label setFont:[UIFont systemFontOfSize:19]]; [label setTextColor:[UIColor labelColor]]; [label setAutoresizingMask:2 | 16]; [view addSubview:label];
}
@end

@interface App : UIResponder { UIWindow *window; } @end
@implementation App
- (BOOL)application:(id)app didFinishLaunchingWithOptions:(id)options {
    window = [[UIWindow alloc] initWithFrame:[[UIScreen mainScreen] bounds]]; [window setRootViewController:[Page new]]; [window makeKeyAndVisible]; return 1;
}
@end
int main(int argc, char **argv) { objc_autoreleasePoolPush(); return UIApplicationMain(argc, argv, 0, @"App"); }
