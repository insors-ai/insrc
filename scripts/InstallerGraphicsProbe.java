import java.awt.GraphicsEnvironment;
import java.awt.Toolkit;

class InstallerGraphicsProbe {
    public static void main(String[] args) {
        if (GraphicsEnvironment.isHeadless() || GraphicsEnvironment.getLocalGraphicsEnvironment().getScreenDevices().length == 0) {
            throw new IllegalStateException("No native graphical device for the JetBrains Runtime");
        }
        Toolkit.getDefaultToolkit().sync();
        System.out.println(GraphicsEnvironment.getLocalGraphicsEnvironment().getDefaultScreenDevice().getIDstring());
    }
}
